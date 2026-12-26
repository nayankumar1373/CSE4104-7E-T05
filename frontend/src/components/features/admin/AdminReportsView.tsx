"use client";

import {
  Alert,
  Button,
  Card,
  Grid,
  Group,
  ScrollArea,
  SegmentedControl,
  Stack,
  Table,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconAlertCircle, IconDownload, IconReportAnalytics } from "@tabler/icons-react";
import { useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { hasAuthToken } from "@/lib/api-client";
import { delay } from "@/lib/mock-api";
import { reportsByType } from "@/mock/ai-and-admin";
import { fetchAdminReportCsvApi, fetchAdminReportJsonApi } from "@/services/admin.service";
import type { ReportFormat, ReportType } from "@/types";

function defaultDates() {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  const from = new Date(now.getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
  return { from, to };
}

export function AdminReportsView() {
  const init = defaultDates();
  const [reportType, setReportType] = useState<ReportType>("usage");
  const [fromDate, setFromDate] = useState(init.from);
  const [toDate, setToDate] = useState(init.to);
  const [format, setFormat] = useState<ReportFormat>("csv");
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [livePreview, setLivePreview] = useState<{
    title: string;
    columns: string[];
    rows: string[][];
  } | null>(null);

  const preview = livePreview ?? reportsByType[reportType];

  const downloadReport = async (
    fmt: ReportFormat,
    override?: { title: string; columns: string[]; rows: string[][] },
  ) => {
    const activePreview = override ?? preview;
    if (fmt === "pdf" && hasAuthToken()) {
      notifications.show({
        title: "PDF export unavailable",
        message: "Use CSV or JSON to export live reports from the backend.",
        color: "yellow",
      });
      return;
    }

    let body = "";
    if (fmt === "csv" && hasAuthToken()) {
      const res = await fetchAdminReportCsvApi({
        type: reportType,
        from: fromDate || undefined,
        to: toDate || undefined,
      });
      if (res.ok) {
        body = res.data;
      } else if (res.error.status !== 0) {
        notifications.show({
          title: "Export failed",
          message: res.error.message,
          color: "red",
        });
        return;
      }
    }

    if (!body) {
      body =
        fmt === "json"
          ? JSON.stringify(
              {
                title: activePreview.title,
                from: fromDate,
                to: toDate,
                columns: activePreview.columns,
                rows: activePreview.rows,
              },
              null,
              2,
            )
          : [
              activePreview.columns.join(","),
              ...activePreview.rows.map((r) => r.map((c) => `"${c}"`).join(",")),
            ].join("\n");
    }

    const ext = fmt === "json" ? "json" : fmt === "csv" ? "csv" : "txt";
    const mime =
      fmt === "json"
        ? "application/json;charset=utf-8"
        : fmt === "csv"
          ? "text/csv;charset=utf-8"
          : "text/plain;charset=utf-8";
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `edunexa-${reportType}-report.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    notifications.show({
      title: `Downloaded ${fmt.toUpperCase()}`,
      message: `Saved edunexa-${reportType}-report.${ext}.`,
      color: "teal",
    });
  };

  const handleGenerate = async () => {
    setErrorMsg(null);
    setGenerating(true);

    if (hasAuthToken()) {
      const res = await fetchAdminReportJsonApi({
        type: reportType,
        from: fromDate || undefined,
        to: toDate || undefined,
      });
      setGenerating(false);
      if (res.ok) {
        setLivePreview(res.data);
        notifications.show({
          title: "Report generated",
          message: `Loaded ${res.data.rows.length} rows for ${fromDate} – ${toDate}.`,
          color: "teal",
        });
        if (format === "csv" || format === "json") {
          void downloadReport(format, res.data);
        }
        return;
      }
      if (res.error.status !== 0) {
        setErrorMsg(res.error.message);
        notifications.show({
          title: "Could not generate report",
          message: res.error.message,
          color: "red",
        });
        return;
      }
    }

    await delay(350);
    setLivePreview(null);
    setGenerating(false);
    notifications.show({
      title: "Report generated",
      message: `Showing local preview for ${fromDate} – ${toDate}.`,
      color: "teal",
    });
  };

  return (
    <Stack gap="lg">
      <PageHeader title="Reports" />

      {errorMsg && (
        <Alert color="red" icon={<IconAlertCircle size={16} />} title="Report error">
          {errorMsg}
        </Alert>
      )}

      <Grid gap="md" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Card>
            <Stack gap="md">
              <Text fw={700} fz="md">
                Report settings
              </Text>

              <div>
                <Text fz="sm" fw={600} mb={6}>
                  Report type
                </Text>
                <SegmentedControl
                  fullWidth
                  value={reportType}
                  onChange={(v) => setReportType(v as ReportType)}
                  data={[
                    { label: "Usage", value: "usage" },
                    { label: "User growth", value: "growth" },
                    { label: "Payments", value: "payments" },
                  ]}
                />
              </div>

              <TextInput
                type="date"
                label="From"
                value={fromDate}
                onChange={(e) => setFromDate(e.currentTarget.value)}
              />

              <TextInput
                type="date"
                label="To"
                value={toDate}
                onChange={(e) => setToDate(e.currentTarget.value)}
              />

              <div>
                <Text fz="sm" fw={600} mb={6}>
                  Format
                </Text>
                <SegmentedControl
                  fullWidth
                  value={format}
                  onChange={(v) => setFormat(v as ReportFormat)}
                  data={[
                    { label: "JSON", value: "json" },
                    { label: "CSV", value: "csv" },
                    { label: "PDF", value: "pdf" },
                  ]}
                />
              </div>

              <Button
                fullWidth
                size="md"
                leftSection={<IconReportAnalytics size={17} />}
                loading={generating}
                onClick={handleGenerate}
              >
                Generate report
              </Button>
            </Stack>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Card>
            <Group justify="space-between" mb="md" wrap="wrap">
              <Text fw={700} fz="md">
                {preview.title}
              </Text>

              <Group gap="xs">
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<IconDownload size={14} />}
                  onClick={() => void downloadReport("csv")}
                >
                  CSV
                </Button>
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<IconDownload size={14} />}
                  onClick={() => void downloadReport("json")}
                >
                  JSON
                </Button>
              </Group>
            </Group>

            <ScrollArea>
              <Table miw={540}>
                <Table.Thead>
                  <Table.Tr>
                    {preview.columns.map((col) => (
                      <Table.Th key={col}>{col}</Table.Th>
                    ))}
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {preview.rows.length === 0 ? (
                    <Table.Tr>
                      <Table.Td colSpan={preview.columns.length} py="lg">
                        <Text ta="center" fz="sm" c="dimmed">
                          No records found for this date range.
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  ) : (
                    preview.rows.map((row, rIdx) => (
                      <Table.Tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <Table.Td key={cIdx}>
                            <Text fz="sm" fw={cIdx === 0 ? 700 : 400}>
                              {cell}
                            </Text>
                          </Table.Td>
                        ))}
                      </Table.Tr>
                    ))
                  )}
                </Table.Tbody>
              </Table>
            </ScrollArea>
          </Card>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
