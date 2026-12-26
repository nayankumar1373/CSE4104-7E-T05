"use client";

import {
  Anchor,
  Box,
  Group,
  SegmentedControl,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import {
  IconArrowRight,
  IconBrandYoutube,
  IconCards,
  IconFileText,
  IconHelpHexagon,
  IconNotes,
  IconPhoto,
  IconWorld,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { DocumentPreviewModal } from "@/components/features/documents/DocumentPreviewModal";
import { useWorkspace } from "@/stores/workspace";
import type { ActivityKind, DocumentType, StudyDocument } from "@/types";
import classes from "./DashboardView.module.css";

const activityIcon: Record<ActivityKind, typeof IconCards> = {
  flashcards: IconCards,
  quiz: IconHelpHexagon,
  chat: IconFileText,
  notes: IconNotes,
};

const activityHref: Record<ActivityKind, string> = {
  flashcards: "/flashcards",
  quiz: "/quizzes",
  chat: "/chat-pdf",
  notes: "/notes",
};

const docIcon: Record<DocumentType, typeof IconFileText> = {
  pdf: IconFileText,
  youtube: IconBrandYoutube,
  image: IconPhoto,
  web: IconWorld,
};

function extractActivityTarget(title: string): string {
  const quoted = title.match(/[“"]([^”"]+)[”"]/);
  if (quoted?.[1]) return quoted[1].trim();
  const inMatch = title.match(/\bin\s+(.+)$/i);
  if (inMatch?.[1]) return inMatch[1].trim();
  return title.trim();
}

type RecentsTab = "activities" | "resources";

export function RecentsView() {
  const router = useRouter();
  const activities = useWorkspace((s) => s.activities);
  const documents = useWorkspace((s) => s.documents);
  const [tab, setTab] = useState<RecentsTab>("activities");
  const [previewVideo, setPreviewVideo] = useState<StudyDocument | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "resources") {
      const id = window.requestAnimationFrame(() => setTab("resources"));
      return () => window.cancelAnimationFrame(id);
    }
  }, []);

  const readyDocs = documents.filter((d) => d.status === "ready");

  return (
    <Stack gap="lg">
      <Stack gap="sm" align="flex-start">
        <PageHeader title="Recents" />
        <SegmentedControl
          value={tab}
          onChange={(v) => setTab(v as RecentsTab)}
          size="xs"
          radius="md"
          data={[
            { label: "Recent activities", value: "activities" },
            { label: "Recent resources", value: "resources" },
          ]}
        />
      </Stack>

      {tab === "activities" ? (
        <div>
          <Group justify="space-between" align="baseline" mb="sm">
            <Text fw={600} fz={14} lts="-0.02em">
              Recent activities
            </Text>
            <Anchor component={Link} href="/progress" fz={12} c="dimmed" fw={500}>
              View all
            </Anchor>
          </Group>

          <Stack gap={0}>
            {activities.length === 0 ? (
              <Text fz="sm" c="dimmed" py="xl" ta="center">
                No recent activities yet. Upload a document or start studying to see your activity here.
              </Text>
            ) : (
              activities.map((act) => {
              const Icon = activityIcon[act.kind];
              const target = extractActivityTarget(act.title);
              const href = `${activityHref[act.kind]}?highlight=${encodeURIComponent(target)}`;
              return (
                <UnstyledButton
                  key={act.id}
                  component={Link}
                  href={href}
                  className={classes.listRow}
                >
                  <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
                    <span className={classes.keycap}>
                      <Icon size={16} stroke={1.75} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <Text fz={13.5} fw={500} truncate>
                        {act.title}
                      </Text>
                      <Text fz={12} c="dimmed" ff="monospace" truncate>
                        {act.detail}
                      </Text>
                    </div>
                  </Group>

                  <Group gap="sm" wrap="nowrap" style={{ flexShrink: 0 }}>
                    {act.badge && (
                      <Group gap={6} wrap="nowrap">
                        <Box className={classes.dot} bg="brand.6" />
                        <Text fz={12} c="dimmed" fw={500}>
                          {act.badge}
                        </Text>
                      </Group>
                    )}
                    <IconArrowRight size={14} className={classes.rowArrow} />
                  </Group>
                </UnstyledButton>
              );
            })
            )}
          </Stack>
        </div>
      ) : (
        <div>
          <Group justify="space-between" align="baseline" mb="sm">
            <Text fw={600} fz={14} lts="-0.02em">
              Recent resources
            </Text>
            <Anchor component={Link} href="/documents" fz={12} c="dimmed" fw={500}>
              All files
            </Anchor>
          </Group>

          <Stack gap={0}>
            {readyDocs.map((doc) => {
              const Icon = docIcon[doc.type];
              const subLabel =
                doc.type === "youtube"
                  ? "14 min"
                  : doc.type === "image"
                    ? doc.size
                    : doc.meta;

              return (
                <UnstyledButton
                  key={doc.id}
                  className={classes.listRow}
                  onClick={() => {
                    if (doc.type === "youtube") {
                      setPreviewVideo(doc);
                    } else {
                      router.push(`/documents/${doc.id}?from=recents`);
                    }
                  }}
                >
                  <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
                    <span className={classes.keycap}>
                      <Icon size={16} stroke={1.75} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <Text fz={13.5} fw={500} truncate>
                        {doc.name}
                      </Text>
                      <Text fz={12} c="dimmed" ff="monospace" truncate>
                        {subLabel}
                      </Text>
                    </div>
                  </Group>

                  <Group gap="sm" wrap="nowrap" style={{ flexShrink: 0 }}>
                    <Group gap={6} wrap="nowrap">
                      <Box className={classes.dot} bg="#10B981" />
                      <Text fz={12} c="dimmed" fw={500}>
                        Ready
                      </Text>
                    </Group>
                    <IconArrowRight size={14} className={classes.rowArrow} />
                  </Group>
                </UnstyledButton>
              );
            })}
          </Stack>
        </div>
      )}
      <DocumentPreviewModal
        doc={previewVideo}
        onClose={() => setPreviewVideo(null)}
      />
    </Stack>
  );
}
