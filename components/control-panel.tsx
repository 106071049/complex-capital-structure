"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import type { ChartConfig } from "@/lib/chart-types"

interface ControlPanelProps {
  config: ChartConfig
  onChange: (config: ChartConfig) => void
  modeLabel?: string
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card shadow-xs">
      <header className="border-b border-border px-3 py-2.5">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {description && <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{description}</p>}
      </header>
      <div className="space-y-3.5 p-3">{children}</div>
    </section>
  )
}

function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3">
      <span className="text-xs font-medium text-foreground">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  )
}

export function ControlPanel({ config, onChange, modeLabel }: ControlPanelProps) {
  const updateCanvas = (key: keyof ChartConfig["canvas"], value: number) => {
    onChange({
      ...config,
      canvas: { ...config.canvas, [key]: value },
    })
  }

  const updateAxes = (key: keyof ChartConfig["axes"], value: boolean) => {
    onChange({
      ...config,
      axes: { ...config.axes, [key]: value },
    })
  }

  const updateFan = <K extends keyof ChartConfig["fan"]>(
    key: K,
    value: ChartConfig["fan"][K]
  ) => {
    onChange({
      ...config,
      fan: { ...config.fan, [key]: value },
    })
  }

  const updateLegend = <K extends keyof ChartConfig["legend"]>(
    key: K,
    value: ChartConfig["legend"][K]
  ) => {
    onChange({
      ...config,
      legend: { ...config.legend, [key]: value },
    })
  }

  const updateTypography = <K extends keyof ChartConfig["typography"]>(
    key: K,
    value: ChartConfig["typography"][K]
  ) => {
    onChange({
      ...config,
      typography: { ...config.typography, [key]: value },
    })
  }

  return (
    <div className="h-full overflow-y-auto p-3 space-y-3">
      {modeLabel && (
        <p className="rounded-md bg-muted/60 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
          以下設定只套用在「<span className="font-medium text-foreground">{modeLabel}</span>」的圖表，另一個模式有自己的一份設定。
        </p>
      )}
      <Section title="畫布" description="匯出圖片（1x）的像素尺寸。畫布越大，文字相對越小。">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">寬度 (px)</Label>
            <Input
              type="number"
              value={config.canvas.width}
              onChange={(e) => updateCanvas("width", Number(e.target.value))}
              className="h-8 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">高度 (px)</Label>
            <Input
              type="number"
              value={config.canvas.height}
              onChange={(e) => updateCanvas("height", Number(e.target.value))}
              className="h-8 text-sm tabular-nums"
            />
          </div>
        </div>
      </Section>

      <Section title="文字">
        <div className="grid grid-cols-[88px_1fr] gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">字體大小</Label>
            <Input
              type="number"
              min={8}
              max={32}
              value={config.typography?.fontSize ?? 14}
              onChange={(e) => updateTypography("fontSize", Number(e.target.value))}
              className="h-8 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">字型</Label>
            <select
              value={config.typography?.fontFamily ?? "Arial, sans-serif"}
              onChange={(e) => updateTypography("fontFamily", e.target.value)}
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <option value="Arial, sans-serif">Arial</option>
              <option value="'Times New Roman', serif">Times New Roman</option>
              <option value="'Courier New', monospace">Courier New</option>
              <option value="Georgia, serif">Georgia</option>
              <option value="Verdana, sans-serif">Verdana</option>
              <option value="'Trebuchet MS', sans-serif">Trebuchet MS</option>
              <option value="'Comic Sans MS', cursive">Comic Sans MS</option>
              <option value="Impact, sans-serif">Impact</option>
              <option value="'Noto Sans TC', sans-serif">Noto Sans TC (中文)</option>
              <option value="'Microsoft JhengHei', sans-serif">微軟正黑體</option>
            </select>
          </div>
        </div>
      </Section>

      <Section title="顯示項目">
        <SwitchRow label="X 軸 (Proceeds)" checked={config.axes.showX} onChange={(v) => updateAxes("showX", v)} />
        <SwitchRow label="Y 軸 (Value)" checked={config.axes.showY} onChange={(v) => updateAxes("showY", v)} />
        <SwitchRow label="圖例" checked={config.legend.enabled} onChange={(v) => updateLegend("enabled", v)} />
        <SwitchRow
          label="商品之間的虛線分隔"
          checked={config.fan.showDottedSeparators}
          onChange={(v) => updateFan("showDottedSeparators", v)}
        />
      </Section>

      <Section title="線條粗細">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">外框線</Label>
            <Input
              type="number"
              min={1}
              max={10}
              value={config.fan.outerStrokeWidth}
              onChange={(e) => updateFan("outerStrokeWidth", Number(e.target.value))}
              className="h-8 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">內部線</Label>
            <Input
              type="number"
              min={0.5}
              max={5}
              step={0.5}
              value={config.fan.innerStrokeWidth}
              onChange={(e) => updateFan("innerStrokeWidth", Number(e.target.value))}
              className="h-8 text-sm tabular-nums"
            />
          </div>
        </div>
      </Section>
    </div>
  )
}
