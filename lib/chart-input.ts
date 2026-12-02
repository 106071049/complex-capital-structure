import type { ChartConfig, Layer, Segment } from "./chart-types"
import { defaultChartConfig } from "./chart-types"

/**
 * Input contract for the chart API: what an upstream node (e.g. an AI that has read
 * the preferred stock agreements) sends so this project can draw the chart.
 *
 * Layers are listed from the BOTTOM of the triangle up: layers[0] is Layer 1.
 */
export interface ChartInput {
  mode?: "pre-case" | "post-case"
  scale?: "equal" | "proportional"
  topLayerPercent?: number
  colors?: Record<string, string>
  layers: ChartInputLayer[]
}

export interface ChartInputLayer {
  name?: string
  upperBreakpoint?: number | null
  heightPercent?: number
  segments: ChartInputSegment[]
}

export interface ChartInputSegment {
  label: string
  share: number
  color?: string
}

export interface InputIssue {
  path: string
  message: string
}

export interface ChartBuildResult {
  config: ChartConfig
  mode: "pre-case" | "post-case"
  warnings: InputIssue[]
  summary: {
    name: string
    heightPercent: number
    upperBreakpoint: number | null
    segments: { label: string; percent: number }[]
  }[]
}

const MAX_LAYERS = 30
const MAX_SEGMENTS = 30

// Light tints: labels are drawn in black on top of them
const PALETTE = [
  "#86efac", "#fdba74", "#bfdbfe", "#fcd34d", "#fecaca",
  "#c4b5fd", "#fda4af", "#a7f3d0", "#fde68a", "#ddd6fe",
  "#93c5fd", "#fed7aa", "#bbf7d0", "#fef08a", "#e9d5ff",
]

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)
const isHexColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
const labelKey = (label: string) => label.trim().toLowerCase()
const round = (value: number, digits = 4) => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/** Machine-readable description of the input, served by GET /api/chart for the upstream node. */
export const chartInputSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "ComplexCapitalStructureChartInput",
  type: "object",
  required: ["layers"],
  additionalProperties: false,
  properties: {
    mode: {
      enum: ["pre-case", "post-case"],
      default: "pre-case",
      description: "pre-case: 進案前，依合約條款整理的分配結構。post-case: 進案後，已有估值與各 Breakpoint 金額。",
    },
    scale: {
      enum: ["equal", "proportional"],
      description:
        "層級高度的決定方式。equal: 每層等高（示意圖）。proportional: 依各層的金額區間大小。未指定時 pre-case 用 equal、post-case 用 proportional。",
    },
    topLayerPercent: {
      type: "number",
      exclusiveMinimum: 0,
      exclusiveMaximum: 100,
      description: "最上層沒有上限金額時，它佔整張圖高度的百分比。未指定時與其他層的平均高度相同。只在 proportional 時使用。",
    },
    colors: {
      type: "object",
      additionalProperties: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
      description: "選填。指定金融商品顏色，鍵為商品名稱，值為 #RRGGBB。未指定的商品自動配色。",
    },
    layers: {
      type: "array",
      minItems: 1,
      maxItems: MAX_LAYERS,
      description: "由底層往上排列：第一個元素是 Layer 1（最先受償的區間），最後一個是最上層。",
      items: {
        type: "object",
        required: ["segments"],
        additionalProperties: false,
        properties: {
          name: { type: "string", description: "選填。未指定時自動命名為 Layer N（N 由底層起算）。" },
          upperBreakpoint: {
            type: ["number", "null"],
            description:
              "這一層上緣的 Breakpoint 累計金額（整體股權價值達到這個金額時，分配方式改變）。必須由下往上遞增。只有最上層可以是 null 或省略，代表沒有上限。",
          },
          heightPercent: {
            type: "number",
            exclusiveMinimum: 0,
            description: "選填。直接指定這層的高度比例；要用就每一層都要給，會自動換算成合計 100%。",
          },
          segments: {
            type: "array",
            minItems: 1,
            maxItems: MAX_SEGMENTS,
            description: "在這個區間內參與分配的金融商品。",
            items: {
              type: "object",
              required: ["label", "share"],
              additionalProperties: false,
              properties: {
                label: { type: "string", description: "金融商品名稱。同一商品在各層必須使用完全相同的名稱。" },
                share: {
                  type: "number",
                  minimum: 0,
                  description:
                    "這個商品在本層的分配權重。可以是百分比、股數或金額，同一層內用同一種單位即可，系統會換算成合計 100%。",
                },
                color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$", description: "選填。#RRGGBB。" },
              },
            },
          },
        },
      },
    },
  },
} as const

export const chartInputExample: ChartInput = {
  mode: "pre-case",
  layers: [
    {
      upperBreakpoint: 5000000,
      segments: [{ label: "Preferred A", share: 100 }],
    },
    {
      upperBreakpoint: 12000000,
      segments: [
        { label: "Common Shares", share: 8000000 },
        { label: "Preferred A", share: 2000000 },
      ],
    },
    {
      upperBreakpoint: null,
      segments: [
        { label: "Common Shares", share: 8000000 },
        { label: "Options", share: 1000000 },
        { label: "Preferred A", share: 2000000 },
      ],
    },
  ],
}

/** Checks the input and reports every problem found, with the path of the offending field. */
export function validateChartInput(input: unknown): InputIssue[] {
  const errors: InputIssue[] = []
  const add = (path: string, message: string) => errors.push({ path, message })

  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    add("", "請傳入一個 JSON 物件")
    return errors
  }
  const data = input as Record<string, unknown>

  for (const key of Object.keys(data)) {
    if (!["mode", "scale", "topLayerPercent", "colors", "layers"].includes(key)) {
      add(key, `不認得的欄位「${key}」`)
    }
  }
  if (data.mode !== undefined && data.mode !== "pre-case" && data.mode !== "post-case") {
    add("mode", 'mode 只能是 "pre-case" 或 "post-case"')
  }
  if (data.scale !== undefined && data.scale !== "equal" && data.scale !== "proportional") {
    add("scale", 'scale 只能是 "equal" 或 "proportional"')
  }
  if (data.topLayerPercent !== undefined) {
    if (!isFiniteNumber(data.topLayerPercent) || data.topLayerPercent <= 0 || data.topLayerPercent >= 100) {
      add("topLayerPercent", "topLayerPercent 必須是大於 0、小於 100 的數字")
    }
  }
  if (data.colors !== undefined) {
    if (typeof data.colors !== "object" || data.colors === null || Array.isArray(data.colors)) {
      add("colors", "colors 必須是物件，例如 { \"Preferred A\": \"#bfdbfe\" }")
    } else {
      for (const [label, color] of Object.entries(data.colors as Record<string, unknown>)) {
        if (!isHexColor(color)) add(`colors.${label}`, "顏色必須是 #RRGGBB 格式")
      }
    }
  }

  if (!Array.isArray(data.layers)) {
    add("layers", "layers 必須是陣列（由底層往上排列）")
    return errors
  }
  if (data.layers.length === 0) add("layers", "至少需要一層")
  if (data.layers.length > MAX_LAYERS) add("layers", `最多 ${MAX_LAYERS} 層`)

  const layerCount = data.layers.length
  let previousBreakpoint: number | null = null
  let withHeight = 0
  let withBreakpoint = 0
  const missingBreakpoint: number[] = [] // layers below the top one without an upper breakpoint

  data.layers.forEach((rawLayer: unknown, index: number) => {
    const path = `layers[${index}]`
    if (typeof rawLayer !== "object" || rawLayer === null || Array.isArray(rawLayer)) {
      add(path, "每一層必須是物件")
      return
    }
    const layer = rawLayer as Record<string, unknown>
    for (const key of Object.keys(layer)) {
      if (!["name", "upperBreakpoint", "heightPercent", "segments"].includes(key)) {
        add(`${path}.${key}`, `不認得的欄位「${key}」`)
      }
    }
    if (layer.name !== undefined && (typeof layer.name !== "string" || layer.name.trim() === "")) {
      add(`${path}.name`, "name 必須是非空白的文字")
    }

    const isTop = index === layerCount - 1
    if (layer.upperBreakpoint !== undefined && layer.upperBreakpoint !== null) {
      if (!isFiniteNumber(layer.upperBreakpoint) || layer.upperBreakpoint <= 0) {
        add(`${path}.upperBreakpoint`, "upperBreakpoint 必須是大於 0 的數字（累計金額）")
      } else {
        withBreakpoint++
        if (previousBreakpoint !== null && layer.upperBreakpoint <= previousBreakpoint) {
          add(
            `${path}.upperBreakpoint`,
            `upperBreakpoint 必須由底層往上遞增：這層是 ${layer.upperBreakpoint}，但它下方那層已經是 ${previousBreakpoint}`
          )
        }
        previousBreakpoint = layer.upperBreakpoint
      }
    } else if (!isTop) {
      missingBreakpoint.push(index)
    }

    if (layer.heightPercent !== undefined) {
      if (!isFiniteNumber(layer.heightPercent) || layer.heightPercent <= 0) {
        add(`${path}.heightPercent`, "heightPercent 必須是大於 0 的數字")
      } else {
        withHeight++
      }
    }

    if (!Array.isArray(layer.segments)) {
      add(`${path}.segments`, "segments 必須是陣列")
      return
    }
    if (layer.segments.length === 0) add(`${path}.segments`, "每一層至少需要一個金融商品")
    if (layer.segments.length > MAX_SEGMENTS) add(`${path}.segments`, `每一層最多 ${MAX_SEGMENTS} 個金融商品`)

    const seen = new Set<string>()
    let totalShare = 0
    layer.segments.forEach((rawSegment: unknown, segmentIndex: number) => {
      const segmentPath = `${path}.segments[${segmentIndex}]`
      if (typeof rawSegment !== "object" || rawSegment === null || Array.isArray(rawSegment)) {
        add(segmentPath, "每個金融商品必須是物件")
        return
      }
      const segment = rawSegment as Record<string, unknown>
      for (const key of Object.keys(segment)) {
        if (!["label", "share", "color"].includes(key)) add(`${segmentPath}.${key}`, `不認得的欄位「${key}」`)
      }
      if (typeof segment.label !== "string" || segment.label.trim() === "") {
        add(`${segmentPath}.label`, "label 必須是非空白的文字")
      } else {
        const key = labelKey(segment.label)
        if (seen.has(key)) add(`${segmentPath}.label`, `同一層內「${segment.label}」重複出現，請合併成一筆`)
        seen.add(key)
      }
      if (!isFiniteNumber(segment.share) || segment.share < 0) {
        add(`${segmentPath}.share`, "share 必須是大於或等於 0 的數字")
      } else {
        totalShare += segment.share
      }
      if (segment.color !== undefined && !isHexColor(segment.color)) {
        add(`${segmentPath}.color`, "顏色必須是 #RRGGBB 格式")
      }
    })
    if (layer.segments.length > 0 && totalShare <= 0) {
      add(`${path}.segments`, "這一層所有商品的 share 都是 0，至少要有一個大於 0")
    }
  })

  // Breakpoints: either none at all, or every layer below the top one has one
  if (withBreakpoint > 0) {
    missingBreakpoint.forEach((index) =>
      add(`layers[${index}].upperBreakpoint`, "只有最上層可以省略 upperBreakpoint；要嘛每一層都不給，要嘛最上層以外都要給")
    )
  }
  if (withHeight > 0 && withHeight < layerCount) {
    add("layers", "heightPercent 要用就每一層都要給")
  }
  if (data.scale === "proportional" && withHeight === 0 && (withBreakpoint === 0 || missingBreakpoint.length > 0)) {
    add("scale", "proportional 需要每一層（最上層可除外）都有 upperBreakpoint")
  }

  return errors
}

/** Turns a validated input into the chart configuration used by the editor. */
export function buildChartConfig(input: ChartInput): ChartBuildResult {
  const warnings: InputIssue[] = []
  const mode = input.mode ?? "pre-case"
  const count = input.layers.length
  const top = input.layers[count - 1]
  const topIsOpen = top.upperBreakpoint === undefined || top.upperBreakpoint === null
  const hasBreakpoints = input.layers.some((layer) => isFiniteNumber(layer.upperBreakpoint))
  const hasHeights = input.layers.every((layer) => isFiniteNumber(layer.heightPercent))
  const scale = input.scale ?? (mode === "post-case" && hasBreakpoints ? "proportional" : "equal")

  // ----- layer heights (bottom -> top) -----
  let heights: number[]
  if (hasHeights) {
    const total = input.layers.reduce((sum, layer) => sum + (layer.heightPercent as number), 0)
    heights = input.layers.map((layer) => ((layer.heightPercent as number) / total) * 100)
  } else if (scale === "proportional") {
    const increments = input.layers.map((layer, index) => {
      if (!isFiniteNumber(layer.upperBreakpoint)) return null
      const below = index === 0 ? 0 : (input.layers[index - 1].upperBreakpoint as number)
      return layer.upperBreakpoint - below
    })
    const closedTotal = increments.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    const topPercent = topIsOpen ? input.topLayerPercent ?? 100 / count : 0
    heights = increments.map((value) => (value === null ? topPercent : (value / closedTotal) * (100 - topPercent)))
    if (topIsOpen) {
      warnings.push({
        path: `layers[${count - 1}]`,
        message: `最上層沒有上限金額，高度以整張圖的 ${round(topPercent, 2)}% 示意，不代表實際比例`,
      })
    }
  } else {
    heights = input.layers.map(() => 100 / count)
    if (hasBreakpoints) {
      warnings.push({ path: "scale", message: "層級以等高示意，高度不代表金額區間的大小" })
    }
  }

  // ----- colours: one per instrument, assigned in order of first appearance -----
  const colorByLabel = new Map<string, string>()
  Object.entries(input.colors ?? {}).forEach(([label, color]) => colorByLabel.set(labelKey(label), color))
  input.layers.forEach((layer) =>
    layer.segments.forEach((segment) => {
      if (segment.color && !colorByLabel.has(labelKey(segment.label))) {
        colorByLabel.set(labelKey(segment.label), segment.color)
      }
    })
  )
  const taken = new Set([...colorByLabel.values()].map((color) => color.toLowerCase()))
  const freeColors = PALETTE.filter((color) => !taken.has(color))
  let nextColor = 0
  const colorFor = (label: string) => {
    const key = labelKey(label)
    if (!colorByLabel.has(key)) {
      const pool = freeColors.length > 0 ? freeColors : PALETTE
      colorByLabel.set(key, pool[nextColor % pool.length])
      nextColor++
    }
    return colorByLabel.get(key) as string
  }

  // ----- total value: known only when the top layer has an upper breakpoint -----
  const totalValue = !topIsOpen && isFiniteNumber(top.upperBreakpoint) ? top.upperBreakpoint : null

  const builtBottomUp: Layer[] = input.layers.map((layer, index) => {
    const totalShare = layer.segments.reduce((sum, segment) => sum + segment.share, 0)
    const segments: Segment[] = layer.segments
      .filter((segment) => segment.share > 0)
      .map((segment, segmentIndex) => ({
        id: `s${segmentIndex + 1}`,
        label: segment.label.trim(),
        percent: round((segment.share / totalShare) * 100),
        color: colorFor(segment.label),
      }))

    const built: Layer = {
      id: `L${index + 1}`,
      name: layer.name?.trim() || `Layer ${index + 1}`,
      height: 100,
      percent: round(heights[index]),
      segments,
    }

    // The chart keeps a breakpoint on the layer ABOVE the boundary: this layer's lower
    // boundary is the upper breakpoint of the layer beneath it.
    const below = index > 0 ? input.layers[index - 1].upperBreakpoint : undefined
    if (isFiniteNumber(below)) {
      built.value = below
      if (totalValue) {
        built.cumulativeAmount = below
        built.cumulativePercent = round((below / totalValue) * 100, 2)
      }
    }
    return built
  })

  if (hasBreakpoints && !totalValue) {
    warnings.push({
      path: `layers[${count - 1}].upperBreakpoint`,
      message: "沒有整體股權價值（最上層沒有上限金額），Breakpoint 只顯示金額、不顯示佔比",
    })
  }

  const config: ChartConfig = {
    ...defaultChartConfig,
    // the editor stores layers from the top of the triangle down
    layers: [...builtBottomUp].reverse(),
    breakpointDisplay: hasBreakpoints && !totalValue ? "amount" : "amount-percent",
  }

  return {
    config,
    mode,
    warnings,
    summary: builtBottomUp.map((layer, index) => ({
      name: layer.name,
      heightPercent: round(layer.percent ?? 0, 2),
      upperBreakpoint: isFiniteNumber(input.layers[index].upperBreakpoint) ? (input.layers[index].upperBreakpoint as number) : null,
      segments: layer.segments.map((segment) => ({ label: segment.label, percent: round(segment.percent, 2) })),
    })),
  }
}
