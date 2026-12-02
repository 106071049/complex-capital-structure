import { NextResponse } from "next/server"
import {
  buildChartConfig,
  chartInputExample,
  chartInputSchema,
  validateChartInput,
  type ChartInput,
} from "@/lib/chart-input"

// Chart API: an upstream node posts the capital structure it has worked out (for example
// after reading the preferred stock agreements) and gets back the chart configuration
// plus a link that opens it in the editor.
//
// With the app's basePath the full path is /complex-capital/api/chart.

const BASE_PATH = "/complex-capital"

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
}

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: CORS_HEADERS })

// Set CHART_API_KEY to require "Authorization: Bearer <key>" on POST. Without it the endpoint is open.
function isAuthorized(request: Request): boolean {
  const expected = process.env.CHART_API_KEY
  if (!expected) return true
  return request.headers.get("authorization") === `Bearer ${expected}`
}

function publicOrigin(request: Request): string {
  const url = new URL(request.url)
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host
  const protocol = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")
  return `${protocol}://${host}`
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
}

/** Describes the input so the upstream node (or the AI writing the JSON) knows what to send. */
export function GET() {
  return json({
    name: "複雜資本結構圖 API",
    usage: "POST 一個符合 inputSchema 的 JSON 到這個網址，會回傳圖表設定與可開啟編輯器的連結。",
    rules: [
      "layers 由底層往上排列：第一個元素是 Layer 1（最先受償的區間），最後一個是最上層。",
      "每一層代表兩個 Breakpoint 之間的區間；segments 列出在這個區間內參與分配的金融商品。",
      "share 是分配權重，可以填百分比、股數或金額，同一層內用同一種單位即可，系統會換算成合計 100%。",
      "同一個金融商品在各層必須使用完全相同的名稱，圖上才會是同一個顏色。",
      "upperBreakpoint 是該層上緣的累計金額，必須由下往上遞增；只有最上層可以是 null（沒有上限）。",
      "進案前還沒有金額時，可以每一層都不給 upperBreakpoint，圖會以等高的層級示意。",
      "進案後（post-case）請讓最上層的 upperBreakpoint 等於整體股權價值，Breakpoint 才能顯示累計佔比。",
    ],
    inputSchema: chartInputSchema,
    example: chartInputExample,
    response: {
      ok: "true 表示成功",
      config: "本專案的圖表設定，可直接用編輯器的「匯入」載入",
      editorUrl: "開啟後直接在編輯器顯示這張圖的連結",
      summary: "系統實際採用的層級高度與各商品佔比（由底層往上），用來核對",
      warnings: "不影響繪圖、但需要留意的事項",
      errors: "ok 為 false 時，列出每個有問題的欄位（path）與原因（message）",
    },
  })
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return json({ ok: false, errors: [{ path: "", message: "未授權：請在 Authorization 標頭帶上 Bearer 金鑰" }] }, 401)
  }

  let input: unknown
  try {
    input = await request.json()
  } catch {
    return json({ ok: false, errors: [{ path: "", message: "內容不是有效的 JSON" }] }, 400)
  }

  const errors = validateChartInput(input)
  if (errors.length > 0) {
    return json({ ok: false, errors }, 400)
  }

  const result = buildChartConfig(input as ChartInput)
  const encoded = Buffer.from(JSON.stringify(result.config), "utf-8").toString("base64url")
  const editorUrl = `${publicOrigin(request)}${BASE_PATH}#mode=${result.mode}&config=${encoded}`

  return json({
    ok: true,
    mode: result.mode,
    editorUrl,
    summary: result.summary,
    warnings: result.warnings,
    config: result.config,
  })
}
