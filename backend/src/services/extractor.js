'use strict';
const zlib = require('node:zlib');

const DEFAULT_CHUNK_SIZE = 2600;
const DEFAULT_OVERLAP = 300;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_WEB_BYTES = 3 * 1024 * 1024;
const MAX_WEB_REDIRECTS = 5;
const MAX_ZIP_ENTRIES = 500;
const MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;

/* ---------------- Text normalization, token estimation & HTML helpers ---------------- */

function decodeHtmlEntities(input) {
  return String(input || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number.parseInt(n, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code)
        : '';
    });
}

function normalizeWhitespace(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Estimates LLM token count accounting for whitespace-delimited words,
 * code/punctuation density, and non-ASCII/Unicode scripts (e.g. Bangla, math symbols).
 */
function estimateTokens(text) {
  const str = String(text || '').trim();
  if (!str) return 0;
  const words = str.split(/\s+/).filter(Boolean).length;
  const nonAscii = (str.match(/[^\x20-\x7E\n\r\t]/g) || []).length;
  const codePunct = (str.match(/[{}[\]()=<>+\-*/\\|;:]/g) || []).length;
  const wordEstimate = Math.ceil(words * 1.35 + nonAscii * 0.6 + codePunct * 0.25);
  const charEstimate = Math.ceil(str.length / 4);
  return Math.max(1, Math.max(wordEstimate, charEstimate));
}

function stripHtmlToText(html) {
  const raw = String(html || '');
  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? normalizeWhitespace(decodeHtmlEntities(titleMatch[1])) : null;

  const cleaned = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|head)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|section|article|li|h[1-6]|tr|br|blockquote|pre)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const text = normalizeWhitespace(decodeHtmlEntities(cleaned));
  return { title, text };
}

/* ---------------- Chunking ---------------- */

/**
 * Splits a block of text into overlapping chunks (~2,600 chars / ~650-800 tokens).
 * Preserves pageNumber, sectionTitle, startSeconds, endSeconds, and token_count.
 */
function chunkText(
  rawText,
  {
    chunkSize = DEFAULT_CHUNK_SIZE,
    overlap = DEFAULT_OVERLAP,
    pageNumber = null,
    sectionTitle = null,
    startSeconds = null,
    endSeconds = null,
  } = {},
) {
  const text = normalizeWhitespace(rawText);
  if (!text) return [];
  const baseMeta = {
    page_number: pageNumber,
    section_title: sectionTitle ? String(sectionTitle).slice(0, 200) : null,
    start_seconds: startSeconds,
    end_seconds: endSeconds,
  };
  if (text.length <= chunkSize) {
    return [{ content: text, ...baseMeta, token_count: estimateTokens(text) }];
  }

  const chunks = [];
  const safeOverlap = Math.min(overlap, Math.floor(chunkSize / 3));
  let start = 0;

  while (start < text.length) {
    let end = Math.min(text.length, start + chunkSize);
    if (end < text.length) {
      const windowStart = Math.max(start + Math.floor(chunkSize * 0.6), start + 1);
      const slice = text.slice(windowStart, end);
      const paraBreak = slice.lastIndexOf('\n\n');
      const sentBreak = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '));
      const wordBreak = slice.lastIndexOf(' ');
      if (paraBreak !== -1) end = windowStart + paraBreak + 2;
      else if (sentBreak !== -1) end = windowStart + sentBreak + 2;
      else if (wordBreak !== -1) end = windowStart + wordBreak + 1;
    }

    const content = text.slice(start, end).trim();
    if (content) {
      chunks.push({ content, ...baseMeta, token_count: estimateTokens(content) });
    }
    if (end >= text.length) break;
    start = Math.max(end - safeOverlap, start + 1);
  }

  return chunks;
}

/** Chunks page-by-page PDF/DOCX/PPTX text while preserving exact 1-based page_number, section_title, and chunk_index. */
function chunkPages(pages, opts = {}) {
  const result = [];
  let idx = 0;
  for (const page of pages) {
    const pieces = chunkText(page.text, {
      ...opts,
      pageNumber: page.pageNumber,
      sectionTitle: page.sectionTitle ?? null,
    });
    for (const p of pieces) {
      result.push({
        chunk_index: idx,
        content: p.content,
        page_number: p.page_number,
        section_title: p.section_title ?? null,
        start_seconds: null,
        end_seconds: null,
        token_count: p.token_count,
      });
      idx += 1;
    }
  }
  return result;
}

/* ---------------- Safe Zero-Dependency ZIP & OOXML (DOCX / PPTX) Extraction ---------------- */

function readZipEntries(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error('Uploaded file is not a valid ZIP/Office archive');
  }
  // Locate End of Central Directory (EOCD) signature 0x06054b50 from end
  const searchStart = Math.max(0, buffer.length - 65_557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= searchStart; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Uploaded file is not a valid ZIP/Office archive');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(`Archive contains too many entries (max ${MAX_ZIP_ENTRIES})`);
  }
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > buffer.length) {
    throw new Error('Corrupt ZIP central directory');
  }

  const entries = new Map();
  let offset = cdOffset;
  let totalInflated = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory header');
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);

    const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    offset += 46 + nameLen + extraLen + commentLen;

    // Path traversal guard
    if (name.includes('..') || name.startsWith('/') || name.startsWith('\\')) {
      throw new Error('Unsafe path detected in Office archive');
    }

    totalInflated += uncompressedSize;
    if (totalInflated > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error('Office file exceeds maximum allowed uncompressed size');
    }

    if (name.endsWith('/')) continue; // directory entry
    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error('Corrupt ZIP local file header');
    }
    const lNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) {
      throw new Error('Truncated ZIP entry data');
    }

    const compressed = buffer.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) {
      data = compressed;
    } else if (method === 8) {
      data = zlib.inflateRawSync(compressed, { maxOutputLength: MAX_ZIP_UNCOMPRESSED_BYTES });
    } else {
      continue; // skip unsupported compression method on non-XML media files
    }
    entries.set(name, data);
  }

  return entries;
}

/** Extracts real paragraphs and heading sections from a .docx buffer. */
async function extractDocxPages(buffer) {
  const entries = readZipEntries(buffer);
  const docXmlBuf = entries.get('word/document.xml');
  if (!docXmlBuf) {
    throw new Error('DOCX archive is missing word/document.xml');
  }
  const xml = docXmlBuf.toString('utf8');
  const paragraphs = [];
  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
  let match;
  while ((match = pRegex.exec(xml)) !== null) {
    const body = match[1];
    const isHeading = /<w:pStyle\b[^>]*w:val="(?:Heading|Title|Subtitle)[^"]*"/i.test(body);
    const runs = [];
    const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi;
    let tMatch;
    while ((tMatch = tRegex.exec(body)) !== null) {
      runs.push(decodeHtmlEntities(tMatch[1]));
    }
    const text = normalizeWhitespace(runs.join(''));
    if (text) paragraphs.push({ text, isHeading });
  }

  if (!paragraphs.length) {
    throw new Error('No readable text could be extracted from this DOCX document');
  }

  // Group paragraphs into logical pages (~2,400 chars each), tracking current section heading
  const pages = [];
  let pageNumber = 1;
  let currentHeading = null;
  let pageLines = [];
  let pageChars = 0;

  for (const para of paragraphs) {
    if (para.isHeading) {
      currentHeading = para.text.slice(0, 200);
    }
    if (pageChars > 0 && pageChars + para.text.length > 2400) {
      pages.push({
        pageNumber,
        sectionTitle: currentHeading,
        text: pageLines.join('\n\n'),
      });
      pageNumber += 1;
      pageLines = [];
      pageChars = 0;
    }
    pageLines.push(para.text);
    pageChars += para.text.length + 2;
  }

  if (pageLines.length) {
    pages.push({
      pageNumber,
      sectionTitle: currentHeading,
      text: pageLines.join('\n\n'),
    });
  }

  return { pages, pageCount: pages.length };
}

/** Extracts real slide text and slide numbers from a .pptx buffer. */
async function extractPptxSlides(buffer) {
  const entries = readZipEntries(buffer);
  const slideKeys = [...entries.keys()]
    .map((key) => {
      const m = key.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return m ? { key, slideNum: Number.parseInt(m[1], 10) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.slideNum - b.slideNum);

  if (!slideKeys.length) {
    throw new Error('PPTX archive contains no readable slides');
  }

  const pages = [];
  for (const { key, slideNum } of slideKeys) {
    const xml = entries.get(key).toString('utf8');
    const lines = [];
    const pRegex = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi;
    let pMatch;
    while ((pMatch = pRegex.exec(xml)) !== null) {
      const runs = [];
      const tRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi;
      let tMatch;
      while ((tMatch = tRegex.exec(pMatch[1])) !== null) {
        runs.push(decodeHtmlEntities(tMatch[1]));
      }
      const line = normalizeWhitespace(runs.join(''));
      if (line) lines.push(line);
    }
    const text = normalizeWhitespace(lines.join('\n'));
    if (text) {
      const sectionTitle = lines[0] ? lines[0].slice(0, 200) : `Slide ${slideNum}`;
      pages.push({ pageNumber: slideNum, sectionTitle, text });
    }
  }

  if (!pages.length) {
    throw new Error('No readable text could be extracted from these PPTX slides');
  }

  return { pages, pageCount: slideKeys.length };
}

/* ---------------- PDF Extraction ---------------- */

async function extractPdfPages(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    throw new Error('Uploaded file is empty or invalid');
  }
  if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new Error('Uploaded file is not a valid PDF document');
  }

  const pdfParse = require('pdf-parse/lib/pdf-parse.js');
  const pages = [];
  let pageCounter = 0;

  const standalone = new Uint8Array(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  );

  await pdfParse(standalone, {
    pagerender: async (pageData) => {
      pageCounter += 1;
      const currentPage = pageCounter;
      const textContent = await pageData.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });
      let lastY;
      let pageText = '';
      for (const item of textContent.items) {
        if (lastY === item.transform[5] || lastY === undefined) {
          pageText += item.str;
        } else {
          pageText += '\n' + item.str;
        }
        lastY = item.transform[5];
      }
      const cleaned = normalizeWhitespace(pageText);
      if (cleaned) {
        const firstLine = cleaned.split('\n')[0]?.trim() || '';
        const sectionTitle = firstLine.length >= 3 && firstLine.length <= 120 ? firstLine : null;
        pages.push({ pageNumber: currentPage, sectionTitle, text: cleaned });
      }
      return cleaned;
    },
  });

  if (!pages.length) {
    throw new Error('No readable text could be extracted from this PDF (it may be scanned or image-only)');
  }

  return { pages, pageCount: pageCounter || pages.length };
}

/* ---------------- YouTube Transcript Extraction ---------------- */

function parseYoutubePlayerResponse(html) {
  const marker = 'ytInitialPlayerResponse';
  const idx = html.indexOf(marker);
  if (idx === -1) return null;
  const braceStart = html.indexOf('{', idx);
  if (braceStart === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = braceStart; i < html.length; i += 1) {
    const ch = html[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(braceStart, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function formatTimestamp(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildTimestampedTranscript(entries) {
  if (!entries.length) return '';
  const out = [];
  let lastBucket = -1;
  for (const item of entries) {
    const sec = Math.max(0, Math.floor(Number(item.startSec) || 0));
    const bucket = Math.floor(sec / 30);
    if (bucket !== lastBucket) {
      out.push(`[${formatTimestamp(sec)}] ${item.text}`);
      lastBucket = bucket;
    } else {
      out.push(item.text);
    }
  }
  return normalizeWhitespace(out.join(' '));
}

/**
 * Chunks timed YouTube caption entries while preserving accurate start_seconds and end_seconds
 * on every chunk (plus inline [MM:SS] markers and 2-entry overlap across chunk boundaries).
 */
function chunkYoutubeEntries(entries, { chunkSize = DEFAULT_CHUNK_SIZE, description = null } = {}) {
  if (!Array.isArray(entries) || !entries.length) return [];
  const chunks = [];
  let i = 0;
  let chunkIndex = 0;

  const cleanDesc = typeof description === 'string' ? description.trim().slice(0, 4000) : '';
  if (cleanDesc) {
    const descContent = `Video Description & Links:\n${cleanDesc}`;
    chunks.push({
      chunk_index: chunkIndex,
      content: descContent,
      page_number: null,
      section_title: 'Video Description & Links',
      start_seconds: null,
      end_seconds: null,
      token_count: estimateTokens(descContent),
    });
    chunkIndex += 1;
  }

  while (i < entries.length) {
    const slice = [];
    let approxLen = 0;
    let j = i;
    while (j < entries.length) {
      const entry = entries[j];
      const nextLen = approxLen + entry.text.length + 10;
      if (slice.length > 0 && nextLen > chunkSize) break;
      slice.push(entry);
      approxLen = nextLen;
      j += 1;
    }
    const content = buildTimestampedTranscript(slice);
    const startSeconds = Math.max(0, Math.floor(Number(slice[0].startSec) || 0));
    const lastEntry = slice[slice.length - 1];
    const endSeconds = Math.max(
      startSeconds,
      Math.floor((Number(lastEntry.startSec) || 0) + (Number(lastEntry.durSec) || 5)),
    );
    if (content) {
      chunks.push({
        chunk_index: chunkIndex,
        content,
        page_number: null,
        section_title: null,
        start_seconds: startSeconds,
        end_seconds: endSeconds,
        token_count: estimateTokens(content),
      });
      chunkIndex += 1;
    }
    if (j >= entries.length) break;
    // Overlap by 2 caption entries so spoken thoughts crossing chunk boundaries aren't lost
    i = Math.max(i + 1, j - 2);
  }

  return chunks;
}

function parseCaptionEntries(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      if (Array.isArray(json.events)) {
        const entries = [];
        for (const ev of json.events) {
          if (!Array.isArray(ev.segs)) continue;
          const line = ev.segs.map((s) => s.utf8 || '').join('').trim();
          if (line && line !== '\n') {
            entries.push({
              startSec: (Number(ev.tStartMs) || 0) / 1000,
              durSec: (Number(ev.dDurationMs) || 4000) / 1000,
              text: line,
            });
          }
        }
        if (entries.length) return entries;
      }
    } catch {
      // fall through to XML parser
    }
  }

  const entries = [];
  const textRegex = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
  let match;
  while ((match = textRegex.exec(trimmed)) !== null) {
    const startAttr = match[1].match(/\bstart="([^"]+)"/i)?.[1];
    const durAttr = match[1].match(/\bdur="([^"]+)"/i)?.[1];
    const segment = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ')).trim();
    if (segment) {
      entries.push({
        startSec: Number(startAttr) || 0,
        durSec: Number(durAttr) || 4,
        text: segment,
      });
    }
  }
  if (entries.length > 0) return entries;

  const pRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  while ((match = pRegex.exec(trimmed)) !== null) {
    const tAttr = match[1].match(/\bt="([^"]+)"/i)?.[1];
    const dAttr = match[1].match(/\bd="([^"]+)"/i)?.[1];
    const segment = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ')).trim();
    if (segment) {
      entries.push({
        startSec: (Number(tAttr) || 0) / 1000,
        durSec: (Number(dAttr) || 4000) / 1000,
        text: segment,
      });
    }
  }
  return entries;
}

function parseCaptionPayload(raw) {
  const entries = parseCaptionEntries(raw);
  if (!entries.length) return '';
  return normalizeWhitespace(entries.map((e) => e.text).join(' '));
}

async function fetchWithTimeout(fetchImpl, url, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function pickCaptionTrack(tracks) {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  return (
    tracks.find((tr) => /^en\b/i.test(tr.languageCode || '') && tr.kind !== 'asr') ||
    tracks.find((tr) => /^en\b/i.test(tr.languageCode || '')) ||
    tracks[0]
  );
}

async function fetchYoutubeCaptionsViaInnertube(videoId, apiKey, fetchImpl) {
  const clients = [
    {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)',
    },
    {
      clientName: 'ANDROID',
      clientVersion: '20.10.38',
      ua: 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)',
    },
  ];

  for (const client of clients) {
    try {
      const playerRes = await fetchWithTimeout(
        fetchImpl,
        `https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': client.ua },
          body: JSON.stringify({
            context: {
              client: {
                clientName: client.clientName,
                clientVersion: client.clientVersion,
                hl: 'en',
              },
            },
            videoId,
          }),
        },
      );
      if (!playerRes.ok) continue;
      const data = JSON.parse(await playerRes.text());
      const track = pickCaptionTrack(data?.captions?.playerCaptionsTracklistRenderer?.captionTracks);
      if (!track?.baseUrl) continue;
      const capRes = await fetchWithTimeout(fetchImpl, track.baseUrl, {
        headers: { 'User-Agent': client.ua, 'Accept-Language': 'en-US,en;q=0.9' },
      });
      if (!capRes.ok) continue;
      const capRaw = await capRes.text();
      const entries = parseCaptionEntries(capRaw);
      const transcript = entries.length ? buildTimestampedTranscript(entries) : '';
      if (transcript) {
        const lenSec = Number(data?.videoDetails?.lengthSeconds) || 0;
        const inferredDuration =
          lenSec > 0
            ? lenSec
            : Math.ceil((entries[entries.length - 1]?.startSec || 0) + (entries[entries.length - 1]?.durSec || 0));
        return {
          title: normalizeWhitespace(decodeHtmlEntities(data?.videoDetails?.title || '')) || null,
          description: String(data?.videoDetails?.shortDescription || '').trim().slice(0, 4000) || null,
          transcript,
          entries,
          language: track.languageCode || 'en',
          duration: inferredDuration > 0 ? formatTimestamp(inferredDuration) : null,
          durationSeconds: inferredDuration > 0 ? Math.floor(inferredDuration) : null,
        };
      }
    } catch {
      // try next client
    }
  }
  return null;
}

async function extractYoutubeTranscript(videoId, fetchImpl = globalThis.fetch) {
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const res = await fetchWithTimeout(fetchImpl, watchUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) {
    throw new Error(`Could not load YouTube video page (HTTP ${res.status})`);
  }
  const html = await res.text();
  const player = parseYoutubePlayerResponse(html);
  const titleFromPlayer = player?.videoDetails?.title;
  const titleFromTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s*-\s*YouTube\s*$/i, '');
  const title = normalizeWhitespace(decodeHtmlEntities(titleFromPlayer || titleFromTag || '')) || null;
  const description = String(player?.videoDetails?.shortDescription || '').trim().slice(0, 4000) || null;
  const lenSec = Number(player?.videoDetails?.lengthSeconds) || 0;

  const chosen = pickCaptionTrack(player?.captions?.playerCaptionsTracklistRenderer?.captionTracks);
  if (chosen?.baseUrl) {
    const capRes = await fetchWithTimeout(fetchImpl, chosen.baseUrl, {
      headers: { 'Accept-Language': 'en-US,en;q=0.9' },
    });
    if (capRes.ok) {
      const capRaw = await capRes.text();
      const entries = parseCaptionEntries(capRaw);
      const transcript = entries.length ? buildTimestampedTranscript(entries) : '';
      if (transcript) {
        const inferredDuration =
          lenSec > 0
            ? lenSec
            : Math.ceil((entries[entries.length - 1]?.startSec || 0) + (entries[entries.length - 1]?.durSec || 0));
        return {
          title,
          description,
          transcript,
          entries,
          language: chosen.languageCode || 'en',
          duration: inferredDuration > 0 ? formatTimestamp(inferredDuration) : null,
          durationSeconds: inferredDuration > 0 ? Math.floor(inferredDuration) : null,
        };
      }
    }
  }

  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  if (apiKey) {
    const viaInnertube = await fetchYoutubeCaptionsViaInnertube(videoId, apiKey, fetchImpl);
    if (viaInnertube) {
      return {
        title: viaInnertube.title || title,
        description: viaInnertube.description || description,
        transcript: viaInnertube.transcript,
        entries: viaInnertube.entries,
        language: viaInnertube.language,
        duration: viaInnertube.duration || (lenSec > 0 ? formatTimestamp(lenSec) : null),
        durationSeconds: viaInnertube.durationSeconds || (lenSec > 0 ? Math.floor(lenSec) : null),
      };
    }
  }

  throw new Error('Captions/transcript are disabled or unavailable for this YouTube video');
}

/* ---------------- Web Page Extraction (with SSRF Guard) ---------------- */

function isPrivateIpv4(host) {
  return (
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^0\./.test(host)
  );
}

function isPrivateIpv4MappedSuffix(suffix) {
  if (isPrivateIpv4(suffix)) return true;
  // WHATWG URL normalizes [::ffff:127.0.0.1] to hex form "::ffff:7f00:1"
  const hexMatch = suffix.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (!hexMatch) return false;
  const hi = Number.parseInt(hexMatch[1], 16);
  const lo = Number.parseInt(hexMatch[2], 16);
  const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  return isPrivateIpv4(dotted);
}

function assertSafeWebUrl(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error('Invalid web URL');
  }
  if (!['http:', 'https:'].includes(u.protocol)) {
    throw new Error('Only http and https URLs are allowed');
  }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isIpv6 = host.includes(':');
  const isPrivateIpv6 =
    isIpv6 &&
    (host === '::1' ||
      host === '::' ||
      /^f[cd][0-9a-f]{0,2}:/i.test(host) ||
      /^fe[89ab][0-9a-f]?:/i.test(host) ||
      (/^::ffff:/i.test(host) && isPrivateIpv4MappedSuffix(host.slice(7))));

  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    isPrivateIpv4(host) ||
    isPrivateIpv6
  ) {
    throw new Error('Private or loopback network URLs are not allowed');
  }
}

async function readBoundedResponseText(res, maxBytes = MAX_WEB_BYTES) {
  const contentLengthHeader = res.headers?.get?.('content-length');
  if (contentLengthHeader) {
    const declared = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel?.().catch?.(() => {});
      throw new Error(`Web page exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB`);
    }
  }

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: false });
    let totalBytes = 0;
    const parts = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunkBytes = value ? value.byteLength : 0;
        totalBytes += chunkBytes;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(`Web page exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB`);
        }
        if (value) parts.push(decoder.decode(value, { stream: true }));
      }
      parts.push(decoder.decode());
      return parts.join('');
    } finally {
      reader.releaseLock?.();
    }
  }

  // Fallback for minimal mock responses without a ReadableStream body
  const raw = await res.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw new Error(`Web page exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB`);
  }
  return raw;
}

async function extractWebPage(url, fetchImpl = globalThis.fetch) {
  let currentUrl = url;
  let res;

  for (let hop = 0; hop <= MAX_WEB_REDIRECTS; hop += 1) {
    assertSafeWebUrl(currentUrl);
    res = await fetchWithTimeout(fetchImpl, currentUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; EduNexaBot/1.0)',
        Accept: 'text/html, text/plain;q=0.9, */*;q=0.1',
      },
      redirect: 'manual',
    });

    const isRedirect = res.status >= 300 && res.status < 400;
    if (!isRedirect) break;

    const location = res.headers?.get?.('location');
    await res.body?.cancel?.().catch?.(() => {});
    if (!location) {
      throw new Error(`Could not fetch web page (HTTP ${res.status} redirect without Location header)`);
    }
    if (hop === MAX_WEB_REDIRECTS) {
      throw new Error(`Too many redirects (maximum ${MAX_WEB_REDIRECTS})`);
    }
    currentUrl = new URL(location, currentUrl).toString();
  }

  if (!res.ok) {
    throw new Error(`Could not fetch web page (HTTP ${res.status})`);
  }

  const bounded = await readBoundedResponseText(res, MAX_WEB_BYTES);
  const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
  if (contentType.includes('text/plain')) {
    const text = normalizeWhitespace(bounded);
    if (!text) throw new Error('Web page contained no readable text');
    return { title: null, text };
  }

  const { title, text } = stripHtmlToText(bounded);
  if (!text) {
    throw new Error('Web page contained no readable text');
  }
  return { title, text };
}

function createExtractor({ fetchImpl = globalThis.fetch } = {}) {
  return {
    chunkText,
    chunkPages,
    chunkYoutubeEntries,
    estimateTokens,
    extractPdfPages,
    extractDocxPages,
    extractPptxSlides,
    extractYoutubeTranscript: (videoId) => extractYoutubeTranscript(videoId, fetchImpl),
    extractWebPage: (url) => extractWebPage(url, fetchImpl),
  };
}

module.exports = {
  createExtractor,
  chunkText,
  chunkPages,
  chunkYoutubeEntries,
  estimateTokens,
  formatTimestamp,
  decodeHtmlEntities,
  stripHtmlToText,
  parseCaptionEntries,
  parseCaptionPayload,
  parseYoutubePlayerResponse,
  readZipEntries,
  assertSafeWebUrl,
  extractPdfPages,
  extractDocxPages,
  extractPptxSlides,
  extractYoutubeTranscript,
  extractWebPage,
};
