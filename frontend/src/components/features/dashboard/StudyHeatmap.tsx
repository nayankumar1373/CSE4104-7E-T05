"use client";

import { Box, Group, ScrollArea, Select, Stack, Text, Tooltip } from "@mantine/core";
import { useState } from "react";
import { yearlyStudyHeatmap } from "@/mock/workspace";
import classes from "./StudyHeatmap.module.css";

type RangeKey = "12m" | "6m" | "3m";

const weekSlices: Record<RangeKey, number> = {
  "12m": 52,
  "6m": 26,
  "3m": 13,
};

const levelClass = [
  classes.lvl0,
  classes.lvl1,
  classes.lvl2,
  classes.lvl3,
  classes.lvl4,
] as const;

const weekdayLabels = ["", "monday", "", "wednesday", "", "friday", ""];

export function StudyHeatmap() {
  const [range, setRange] = useState<RangeKey>("12m");
  const countCols = weekSlices[range];
  const offset = yearlyStudyHeatmap.weeks.length - countCols;

  const weeks = yearlyStudyHeatmap.weeks.slice(offset);
  const monthLabels = yearlyStudyHeatmap.monthLabels.slice(offset);

  return (
    <div className={classes.container}>
      <Stack gap="md">
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
          <Select
            aria-label="Activity range"
            w={160}
            size="xs"
            allowDeselect={false}
            value={range}
            onChange={(v) => v && setRange(v as RangeKey)}
            data={[
              { value: "12m", label: "last 12 months" },
              { value: "6m", label: "last 6 months" },
              { value: "3m", label: "last 3 months" },
            ]}
            classNames={{ input: classes.selectInput }}
          />

          <Group gap={5} align="center" wrap="nowrap">
            <Text fz={11} c="dimmed" ff="monospace" mr={2}>
              less
            </Text>
            {levelClass.map((cls, idx) => (
              <span key={idx} className={`${classes.cell} ${cls}`} style={{ cursor: "default" }} />
            ))}
            <Text fz={11} c="dimmed" ff="monospace" ml={2}>
              more
            </Text>
          </Group>
        </Group>

        <ScrollArea scrollbarSize={6} type="auto">
          <div className={classes.gridWrap}>
            <div className={classes.weekdays}>
              {weekdayLabels.map((lbl, idx) => (
                <span key={idx} className={classes.weekdayLabel}>
                  {lbl}
                </span>
              ))}
            </div>

            <Box>
              <div
                className={classes.columns}
                style={{ gridTemplateColumns: `repeat(${weeks.length}, 12px)` }}
              >
                {weeks.map((col, wIdx) => (
                  <div key={wIdx} className={classes.weekCol}>
                    {col.map((day, dIdx) => (
                      <Tooltip
                        key={dIdx}
                        label={
                          day.count === 0
                            ? `${day.dateLabel} · No study activity`
                            : `${day.dateLabel} · ${day.count} ${day.count === 1 ? "activity" : "activities"}`
                        }
                        openDelay={120}
                      >
                        <span className={`${classes.cell} ${levelClass[day.level]}`} />
                      </Tooltip>
                    ))}
                  </div>
                ))}
              </div>

              <div
                className={classes.monthsRow}
                style={{ gridTemplateColumns: `repeat(${weeks.length}, 12px)` }}
              >
                {monthLabels.map((m, idx) => (
                  <span key={idx} className={classes.monthLabel}>
                    {m}
                  </span>
                ))}
              </div>
            </Box>
          </div>
        </ScrollArea>
      </Stack>
    </div>
  );
}
