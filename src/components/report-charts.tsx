import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { ReportDay } from "@/lib/queries";

const revenueConfig = { revenue: { label: "Revenue (EGP)", color: "var(--chart-1)" } } satisfies ChartConfig;
const visitsConfig = {
  visits: { label: "Entries", color: "var(--chart-2)" },
  denied: { label: "Denied", color: "var(--chart-5)" },
} satisfies ChartConfig;

const shortDay = (day: string) => day.slice(5);

export function RevenueChart({ days }: { days: ReportDay[] }) {
  return (
    <ChartContainer config={revenueConfig} className="aspect-auto h-64 w-full">
      <BarChart data={days}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickFormatter={shortDay} tickLine={false} axisLine={false} minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} width={48} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="revenue" fill="var(--color-revenue)" radius={3} />
      </BarChart>
    </ChartContainer>
  );
}

export function AttendanceChart({ days }: { days: ReportDay[] }) {
  return (
    <ChartContainer config={visitsConfig} className="aspect-auto h-64 w-full">
      <BarChart data={days}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickFormatter={shortDay} tickLine={false} axisLine={false} minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="visits" stackId="a" fill="var(--color-visits)" radius={3} />
        <Bar dataKey="denied" stackId="a" fill="var(--color-denied)" radius={3} />
      </BarChart>
    </ChartContainer>
  );
}
