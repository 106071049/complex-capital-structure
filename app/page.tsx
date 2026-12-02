"use client"

import React, { useState, useRef, useCallback, useEffect } from "react"
import { toast } from "sonner"

import {
  Download,
  Upload,
  FileJson,
  ImageIcon,
  FileCode,
  ChevronDown,
  Eye,
  EyeOff,
  RotateCcw,
  Minus,
  Plus,
  Maximize,
  Layers,
  FileSpreadsheet,
  SlidersHorizontal,
  Presentation,
  Undo2,
  Redo2,
  Info,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { ControlPanel } from "@/components/control-panel"
import { DraggableSegmentPanel } from "@/components/draggable-segment-panel"
import { CalculationFilePanel } from "@/components/calculation-file-panel"
import { TriangleChart } from "@/components/triangle-chart"
import type { ChartConfig } from "@/lib/chart-types"
import { defaultChartConfig } from "@/lib/chart-types"
import {
  downloadJSON,
  importFromJSON,
  exportToSVG,
  downloadSVG,
  exportToPNG,
  downloadPNG,
} from "@/lib/export-utils"

type TabId = 'settings' | 'precase' | 'calculation'

type Snapshot = { precase: ChartConfig; calculation: ChartConfig }

// Work in progress is kept in the browser so a reload does not lose it
const STORAGE_KEY = 'complex-capital-structure:autosave:v1'
const SAMPLE_LAYERS_JSON = JSON.stringify(defaultChartConfig.layers)

const PREVIEW_PADDING = 24
const MIN_ZOOM = 0.1
const MAX_ZOOM = 3

const TABS: { id: TabId; label: string; Icon: typeof Layers }[] = [
  { id: 'precase', label: '案前釐清', Icon: Layers },
  { id: 'calculation', label: '引入計算檔', Icon: FileSpreadsheet },
  { id: 'settings', label: '圖表設定', Icon: SlidersHorizontal },
]

const toolbarToggleClass = (active: boolean) =>
  `h-8 gap-1.5 px-2.5 text-xs font-medium ${
    active
      ? 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'
      : 'text-muted-foreground hover:text-foreground'
  }`

export default function TriangleBuilderPage() {
  // Separate configs for each mode
  const [precaseConfig, setPrecaseConfig] = useState<ChartConfig>(defaultChartConfig)
  const [calculationConfig, setCalculationConfig] = useState<ChartConfig>(defaultChartConfig)

  // Separate label positions for each mode
  const [precaseLabelPositions, setPrecaseLabelPositions] = useState<Record<string, { x: number; y: number }>>({})
  const [calculationLabelPositions, setCalculationLabelPositions] = useState<Record<string, { x: number; y: number }>>({})

  // Separate node value positions for each mode
  const [precaseNodeValuePositions, setPrecaseNodeValuePositions] = useState<Record<string, { x: number; y: number }>>({})
  const [calculationNodeValuePositions, setCalculationNodeValuePositions] = useState<Record<string, { x: number; y: number }>>({})

  const [sidebarWidth, setSidebarWidth] = useState(420)
  const [isResizing, setIsResizing] = useState(false)
  const [zoom, setZoom] = useState(1.0)
  const [zoomMode, setZoomMode] = useState<'fit' | 'manual'>('fit')
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 })
  const [activeTab, setActiveTab] = useState<TabId>('precase')
  const [previousMode, setPreviousMode] = useState<'precase' | 'calculation'>('precase')
  const [showBreakpoints, setShowBreakpoints] = useState(true)
  const [hideLabelsInput, setHideLabelsInput] = useState<string>('0')

  // ----- Undo / redo of chart edits (both modes share one timeline) -----
  const latestRef = useRef<Snapshot>({ precase: precaseConfig, calculation: calculationConfig })
  latestRef.current = { precase: precaseConfig, calculation: calculationConfig }
  const historyRef = useRef<{ past: Snapshot[]; future: Snapshot[]; lastPush: number }>({ past: [], future: [], lastPush: 0 })
  const [historySize, setHistorySize] = useState({ past: 0, future: 0 })

  // Remember the state before an edit. Edits arriving in quick succession
  // (typing in a field) are merged into a single undo step.
  const recordHistory = useCallback(() => {
    const history = historyRef.current
    const now = Date.now()
    if (now - history.lastPush > 400) {
      history.past.push(latestRef.current)
      if (history.past.length > 100) history.past.shift()
      history.lastPush = now
    }
    history.future = []
    setHistorySize({ past: history.past.length, future: 0 })
  }, [])

  const updatePrecaseConfig = useCallback((next: ChartConfig) => {
    recordHistory()
    setPrecaseConfig(next)
  }, [recordHistory])

  const updateCalculationConfig = useCallback((next: ChartConfig) => {
    recordHistory()
    setCalculationConfig(next)
  }, [recordHistory])

  const undo = useCallback(() => {
    const history = historyRef.current
    const previous = history.past.pop()
    if (!previous) return
    history.future.push(latestRef.current)
    history.lastPush = 0
    setPrecaseConfig(previous.precase)
    setCalculationConfig(previous.calculation)
    setHistorySize({ past: history.past.length, future: history.future.length })
  }, [])

  const redo = useCallback(() => {
    const history = historyRef.current
    const next = history.future.pop()
    if (!next) return
    history.past.push(latestRef.current)
    history.lastPush = 0
    setPrecaseConfig(next.precase)
    setCalculationConfig(next.calculation)
    setHistorySize({ past: history.past.length, future: history.future.length })
  }, [])

  // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y. Text fields keep their own undo while focused.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      const key = e.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
      e.preventDefault()
      if (key === 'y' || e.shiftKey) {
        redo()
      } else {
        undo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo, redo])

  // Get current mode's config and setters based on active tab or previous mode
  const getCurrentMode = () => activeTab === 'settings' ? previousMode : (activeTab === 'precase' || activeTab === 'calculation' ? activeTab : 'precase')
  const currentMode = getCurrentMode()
  const config = currentMode === 'precase' ? precaseConfig : calculationConfig
  const setConfig = currentMode === 'precase' ? updatePrecaseConfig : updateCalculationConfig
  const labelPositions = currentMode === 'precase' ? precaseLabelPositions : calculationLabelPositions
  const setLabelPositions = currentMode === 'precase' ? setPrecaseLabelPositions : setCalculationLabelPositions
  const nodeValuePositions = currentMode === 'precase' ? precaseNodeValuePositions : calculationNodeValuePositions
  const setNodeValuePositions = currentMode === 'precase' ? setPrecaseNodeValuePositions : setCalculationNodeValuePositions

  // Sync hideLabelsInput with config.hideLabelsBelow
  useEffect(() => {
    setHideLabelsInput(String(config.hideLabelsBelow || 0))
  }, [config.hideLabelsBelow])

  // Handle tab change and track previous mode
  const handleTabChange = (tab: TabId) => {
    // If switching from precase or calculation to settings, remember the mode
    if ((activeTab === 'precase' || activeTab === 'calculation') && tab === 'settings') {
      setPreviousMode(activeTab)
    }
    // If switching from settings to a mode, update previous mode
    if (activeTab === 'settings' && (tab === 'precase' || tab === 'calculation')) {
      setPreviousMode(tab)
    }
    // If switching between precase and calculation, update previous mode
    if ((activeTab === 'precase' || activeTab === 'calculation') && (tab === 'precase' || tab === 'calculation')) {
      setPreviousMode(tab)
    }
    setActiveTab(tab)
  }
  const svgRef = useRef<SVGSVGElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const isResizingRef = useRef(false)
  const previewRef = useRef<HTMLDivElement>(null)

  // Chart's native pixel size. The SVG is always rendered at this size and only
  // scaled with CSS, so exports are unaffected by the preview zoom.
  const chartWidth = config.canvas.width
  const chartHeight = config.canvas.height * (config.displayMode === 'tall' ? 2.5 : 1)

  // Zoom level at which the whole chart is visible in the preview area
  const fitZoom = (() => {
    const availableWidth = previewSize.width - PREVIEW_PADDING * 2
    const availableHeight = previewSize.height - PREVIEW_PADDING * 2
    if (availableWidth <= 0 || availableHeight <= 0 || chartWidth <= 0 || chartHeight <= 0) return 0.5
    const fit = Math.min(availableWidth / chartWidth, availableHeight / chartHeight)
    return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, fit))
  })()
  const effectiveZoom = zoomMode === 'fit' ? fitZoom : zoom
  const effectiveZoomRef = useRef(effectiveZoom)
  effectiveZoomRef.current = effectiveZoom

  const applyZoom = useCallback((next: number) => {
    setZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(next * 100) / 100)))
    setZoomMode('manual')
  }, [])

  // Step to the next / previous multiple of 10%
  const stepZoom = (direction: 1 | -1) => {
    const current = Math.round(effectiveZoom * 100)
    const next = direction === 1 ? Math.floor(current / 10) * 10 + 10 : Math.ceil(current / 10) * 10 - 10
    applyZoom(next / 100)
  }

  // Track the preview area's size so "fit" follows window / sidebar resizing
  useEffect(() => {
    const el = previewRef.current
    if (!el) return
    const update = () => setPreviewSize({ width: el.clientWidth, height: el.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Ctrl / Cmd + wheel zooms the preview
  useEffect(() => {
    const el = previewRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1
      applyZoom(effectiveZoomRef.current * factor)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [applyZoom])

  // Drag an empty area of the preview to scroll it (labels and breakpoint boxes keep their own drag)
  const [isDraggingPreview, setIsDraggingPreview] = useState(false)
  const handlePreviewMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = previewRef.current
    if (!el || e.button !== 0) return
    const target = e.target as Element
    const onChartContent = target.closest('svg') && !target.closest('[data-chart-background]')
    if (onChartContent) return
    if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) return

    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop }
    setIsDraggingPreview(true)
    const onMove = (event: MouseEvent) => {
      el.scrollLeft = start.left - (event.clientX - start.x)
      el.scrollTop = start.top - (event.clientY - start.y)
    }
    const onUp = () => {
      setIsDraggingPreview(false)
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  const commitHideLabels = () => {
    const value = parseFloat(hideLabelsInput) || 0
    const clampedValue = Math.max(0, Math.min(100, value))
    setConfig({
      ...config,
      hideLabelsBelow: clampedValue
    })
    setHideLabelsInput(String(clampedValue))
  }

  // Clear label positions when layers change to prevent misalignment
  // (an import restores the positions saved in the file, so it skips this once)
  const skipLabelResetRef = useRef({ precase: false, calculation: false })

  useEffect(() => {
    if (skipLabelResetRef.current.precase) {
      skipLabelResetRef.current.precase = false
      return
    }
    setPrecaseLabelPositions({})
  }, [precaseConfig.layers.length])

  useEffect(() => {
    if (skipLabelResetRef.current.calculation) {
      skipLabelResetRef.current.calculation = false
      return
    }
    setCalculationLabelPositions({})
  }, [calculationConfig.layers.length])

  // ----- Autosave: restore the previous session on load, then save every change -----
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const saved = JSON.parse(raw)
        const restore = (
          mode: 'precase' | 'calculation',
          applyConfig: (config: ChartConfig) => void,
          applyLabels: (positions: Record<string, { x: number; y: number }>) => void,
          applyNodeValues: (positions: Record<string, { x: number; y: number }>) => void
        ) => {
          const restored = saved?.[mode] ? importFromJSON(JSON.stringify(saved[mode])) : null
          if (!restored) return
          const { layout, ...chartConfig } = restored
          // The layer-count effect above would wipe the restored label positions
          if (chartConfig.layers.length !== defaultChartConfig.layers.length) {
            skipLabelResetRef.current[mode] = true
          }
          applyConfig(chartConfig)
          applyLabels(layout?.labelPositions ?? {})
          applyNodeValues(layout?.nodeValuePositions ?? {})
        }
        restore('precase', setPrecaseConfig, setPrecaseLabelPositions, setPrecaseNodeValuePositions)
        restore('calculation', setCalculationConfig, setCalculationLabelPositions, setCalculationNodeValuePositions)
      }
    } catch (error) {
      console.error("Failed to restore autosave:", error)
    }

    // A link produced by the chart API carries the chart in its hash: open it in the
    // matching mode (it replaces that mode's autosaved chart), then clean the address bar.
    try {
      const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
      const encoded = params.get('config')
      if (encoded) {
        const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
        const bytes = Uint8Array.from(window.atob(base64), (char) => char.charCodeAt(0))
        const linked = importFromJSON(new TextDecoder().decode(bytes))
        if (linked) {
          const { layout, ...chartConfig } = linked
          const linkedMode = params.get('mode') === 'post-case' ? 'calculation' : 'precase'
          skipLabelResetRef.current[linkedMode] = chartConfig.layers.length !== defaultChartConfig.layers.length
          if (linkedMode === 'calculation') {
            setCalculationConfig(chartConfig)
            setCalculationLabelPositions(layout?.labelPositions ?? {})
            setCalculationNodeValuePositions(layout?.nodeValuePositions ?? {})
          } else {
            setPrecaseConfig(chartConfig)
            setPrecaseLabelPositions(layout?.labelPositions ?? {})
            setPrecaseNodeValuePositions(layout?.nodeValuePositions ?? {})
          }
          setActiveTab(linkedMode)
          setPreviousMode(linkedMode)
          toast.success("已載入傳入的資本結構圖", {
            description: `層級數：${chartConfig.layers.length}`,
            duration: 4000,
          })
        } else {
          toast.error("連結中的圖表資料無法讀取", { duration: 4000 })
        }
        window.history.replaceState(null, '', window.location.pathname + window.location.search)
      }
    } catch (error) {
      console.error("Failed to load chart from link:", error)
      toast.error("連結中的圖表資料無法讀取", { duration: 4000 })
    }
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            precase: {
              ...precaseConfig,
              layout: { labelPositions: precaseLabelPositions, nodeValuePositions: precaseNodeValuePositions },
            },
            calculation: {
              ...calculationConfig,
              layout: { labelPositions: calculationLabelPositions, nodeValuePositions: calculationNodeValuePositions },
            },
          })
        )
      } catch (error) {
        console.error("Failed to autosave:", error)
      }
    }, 400)
    return () => window.clearTimeout(timer)
  }, [
    hydrated,
    precaseConfig,
    calculationConfig,
    precaseLabelPositions,
    calculationLabelPositions,
    precaseNodeValuePositions,
    calculationNodeValuePositions,
  ])

  // Put the current mode back to the built-in sample (can be undone)
  const handleReset = () => {
    const confirmed = window.confirm(
      `要把「${currentMode === 'precase' ? '案前釐清模式' : '引入計算檔模式'}」的圖表重設為範例嗎？\n重設後仍可按「復原」取回。`
    )
    if (!confirmed) return
    setConfig(defaultChartConfig)
    setLabelPositions({})
    setNodeValuePositions({})
  }

  // Calculation file mode still showing the built-in sample (nothing uploaded yet)
  const isCalculationSample =
    currentMode === 'calculation' && JSON.stringify(calculationConfig.layers) === SAMPLE_LAYERS_JSON

  // Check if total layer percentages exceed 100%
  const checkTotalPercentage = (): boolean => {
    const totalPercent = config.layers.reduce((sum, layer) => sum + (layer.percent || 0), 0)
    return totalPercent > 100
  }

  // Show confirmation dialog if total exceeds 100%
  const confirmExportIfNeeded = (action: () => void) => {
    if (checkTotalPercentage()) {
      const confirmed = window.confirm(
        "目前各層加總超過100%，請問是否仍然要生成檔案？"
      )
      if (confirmed) {
        action()
      }
    } else {
      action()
    }
  }

  const handleExportJSON = () => {
    confirmExportIfNeeded(() => {
      // Save the hand-placed label / breakpoint positions together with the chart
      downloadJSON(
        { ...config, layout: { labelPositions, nodeValuePositions } },
        "allocation-chart-config.json"
      )
    })
  }

  const handleExportSVG = async () => {
    confirmExportIfNeeded(async () => {
      if (!svgRef.current) return
      const svgString = await exportToSVG(svgRef.current)
      downloadSVG(svgString, "allocation-chart.svg")
    })
  }

  const handleExportPNG = async (scale: number) => {
    confirmExportIfNeeded(async () => {
      if (!svgRef.current) return
      try {
        const blob = await exportToPNG(svgRef.current, scale)
        downloadPNG(blob, `allocation-chart-${scale}x.png`)
      } catch (error) {
        console.error("Failed to export PNG:", error)
        toast.error("匯出 PNG 失敗", {
          description: "請稍後再試",
          duration: 3000,
        })
      }
    })
  }

  const handleExportPPT = async () => {
    confirmExportIfNeeded(async () => {
      if (!svgRef.current) return
      try {
        const { exportToPPT } = await import("@/lib/export-utils")
        await exportToPPT(svgRef.current, "allocation-chart.pptx")
        toast.success("PPT 匯出成功", {
          description: "文件已保存到下載資料夾",
          duration: 3000,
        })
      } catch (error) {
        console.error("Failed to export PPT:", error)
        toast.error("匯出 PPT 失敗", {
          description: "請稍後再試",
          duration: 3000,
        })
      }
    })
  }

  const handleImportJSON = useCallback(() => {
    fileInputRef.current?.click()
  }, [])

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isResizingRef.current) return
    const newWidth = e.clientX
    if (newWidth >= 300 && newWidth <= 600) {
      setSidebarWidth(newWidth)
    }
  }, [])

  const handleMouseUp = useCallback(() => {
    isResizingRef.current = false
    setIsResizing(false)
  }, [])

  const handleMouseDown = (e: React.MouseEvent) => {
    isResizingRef.current = true
    setIsResizing(true)
    e.preventDefault()
  }

  useEffect(() => {
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [handleMouseMove, handleMouseUp])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      const content = event.target?.result as string
      const importedConfig = importFromJSON(content)
      if (importedConfig) {
        const { layout, ...chartConfig } = importedConfig
        // The layer-count effect would wipe the restored positions, so skip it once
        if (chartConfig.layers.length !== config.layers.length) {
          skipLabelResetRef.current[currentMode] = true
        }
        setConfig(chartConfig)
        // Restore saved label / breakpoint positions (older files have none)
        setLabelPositions(layout?.labelPositions ?? {})
        setNodeValuePositions(layout?.nodeValuePositions ?? {})

        const layerCount = chartConfig.layers.length

        toast.success("複雜股權結構成功匯入", {
          description: `層級數：${layerCount}`,
          duration: 4000,
        })
      } else {
        toast.error("匯入失敗", {
          description: "配置文件格式不正確，請確保文件是有效的 JSON 格式",
          duration: 4000,
        })
      }
    }
    reader.onerror = () => {
      toast.error("讀取文件失敗", {
        description: "請重試",
        duration: 3000,
      })
    }
    reader.readAsText(file)
    e.target.value = ""
  }

  return (
    <div className="flex flex-col h-screen bg-background">
      {/* Header */}
      <header className="flex items-center justify-between gap-4 px-5 h-14 border-b border-border bg-card shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="w-5 h-5 text-primary-foreground"
            >
              <path
                d="M3 20L21 4V20H3Z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path d="M12 20V12" stroke="currentColor" strokeWidth="1.5" opacity="0.6" />
            </svg>
          </div>
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold leading-tight text-foreground truncate">
              複雜資本結構
            </h1>
            <p className="text-xs leading-tight text-muted-foreground truncate">
              協助釐清複雜的股權結構
            </p>
          </div>
          <span className="hidden md:inline-flex items-center ml-2 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground whitespace-nowrap">
            {currentMode === 'precase' ? '案前釐清模式' : '引入計算檔模式'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="text-xs text-muted-foreground hover:text-foreground"
            title="把目前模式的圖表重設為範例"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重設
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleImportJSON}
            className="text-xs"
            title="匯入先前匯出的 JSON 設定檔"
          >
            <Upload className="h-3.5 w-3.5" />
            匯入
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="text-xs">
                <Download className="h-3.5 w-3.5" />
                匯出
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">圖片</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => handleExportPNG(1)}>
                <ImageIcon className="h-4 w-4 mr-2" />
                PNG（1x）
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleExportPNG(2)}>
                <ImageIcon className="h-4 w-4 mr-2" />
                PNG（2x）
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleExportPNG(3)}>
                <ImageIcon className="h-4 w-4 mr-2" />
                PNG（3x）
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportSVG}>
                <FileCode className="h-4 w-4 mr-2" />
                SVG 向量圖
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">文件</DropdownMenuLabel>
              <DropdownMenuItem onClick={handleExportPPT}>
                <Presentation className="h-4 w-4 mr-2" />
                PowerPoint 簡報
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportJSON}>
                <FileJson className="h-4 w-4 mr-2" />
                JSON 設定檔
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          onChange={handleFileChange}
          className="hidden"
        />
      </header>

      {/* Main Content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Control Panel */}
        <aside
          ref={sidebarRef}
          className="border-r border-border bg-card overflow-hidden flex flex-col relative shrink-0"
          style={{ width: `${sidebarWidth}px` }}
        >
          <div className="p-3 border-b border-border shrink-0">
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="tablist">
              {TABS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={activeTab === id}
                  onClick={() => handleTabChange(id)}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    activeTab === id
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Mode panels stay mounted so switching tabs keeps their state (e.g. an uploaded Excel file) */}
          <div className={activeTab === 'precase' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
            <DraggableSegmentPanel config={precaseConfig} onChange={updatePrecaseConfig} />
          </div>
          <div className={activeTab === 'calculation' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
            <CalculationFilePanel config={calculationConfig} onChange={updateCalculationConfig} />
          </div>
          {activeTab === 'settings' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <ControlPanel
                config={config}
                onChange={setConfig}
                modeLabel={currentMode === 'precase' ? '案前釐清模式' : '引入計算檔模式'}
              />
            </div>
          )}

          {/* Resizer */}
          <div
            onMouseDown={handleMouseDown}
            className={`absolute top-0 right-0 w-1.5 h-full cursor-col-resize group ${
              isResizing ? 'bg-primary/30' : 'hover:bg-primary/20'
            } transition-colors`}
            style={{ zIndex: 10 }}
            title="拖曳調整面板寬度"
          >
            <div className={`absolute top-1/2 right-0 -translate-y-1/2 w-1 h-16 rounded-l transition-all ${
              isResizing ? 'opacity-100 bg-primary' : 'opacity-0 group-hover:opacity-100 bg-primary/60'
            }`} />
          </div>
        </aside>

        {/* Preview Area */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Toolbar */}
          <div className="flex items-center justify-between gap-3 px-3 h-12 border-b border-border bg-card shrink-0 overflow-x-auto">
            <div className="flex items-center gap-1 shrink-0">
              <Button
                size="sm"
                variant="ghost"
                className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                title="復原 (Ctrl+Z)"
                aria-label="復原"
                disabled={historySize.past === 0}
                onClick={undo}
              >
                <Undo2 className="h-4 w-4" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                title="重做 (Ctrl+Shift+Z)"
                aria-label="重做"
                disabled={historySize.future === 0}
                onClick={redo}
              >
                <Redo2 className="h-4 w-4" />
              </Button>

              <div className="mx-1.5 h-5 w-px bg-border" />

              <Button
                size="sm"
                variant="ghost"
                aria-pressed={config.legend.enabled}
                className={toolbarToggleClass(config.legend.enabled)}
                title={config.legend.enabled ? '點擊隱藏圖例' : '點擊顯示圖例'}
                onClick={() => {
                  setConfig({
                    ...config,
                    legend: {
                      ...config.legend,
                      enabled: !config.legend.enabled
                    }
                  })
                }}
              >
                {config.legend.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                圖例
              </Button>

              <Button
                size="sm"
                variant="ghost"
                aria-pressed={showBreakpoints}
                className={toolbarToggleClass(showBreakpoints)}
                title={showBreakpoints ? '點擊隱藏 Breakpoint 數值' : '點擊顯示 Breakpoint 數值'}
                onClick={() => setShowBreakpoints(!showBreakpoints)}
              >
                {showBreakpoints ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                Breakpoint
              </Button>

              <div className="mx-1.5 h-5 w-px bg-border" />

              <div className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap">
                <label htmlFor="hide-labels-below">隱藏低於</label>
                <div className="relative">
                  <input
                    id="hide-labels-below"
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={hideLabelsInput}
                    onChange={(e) => {
                      setHideLabelsInput(e.target.value)
                    }}
                    onBlur={commitHideLabels}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur()
                      }
                    }}
                    className="no-spinner h-8 w-16 rounded-md border border-input bg-background pl-2 pr-5 text-xs text-foreground tabular-nums outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  />
                  <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[11px]">%</span>
                </div>
                <span>的標籤</span>
              </div>

              <div className="mx-1.5 h-5 w-px bg-border" />

              <Button
                size="sm"
                variant="ghost"
                className="h-8 gap-1.5 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                title="把拖曳過的標籤與 Breakpoint 數值全部放回預設位置"
                onClick={() => {
                  setLabelPositions({})
                  setNodeValuePositions({})
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                標籤歸位
              </Button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <div className="flex items-center rounded-md border border-border bg-background">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 rounded-r-none text-muted-foreground hover:text-foreground"
                  title="縮小"
                  onClick={() => stepZoom(-1)}
                >
                  <Minus className="h-3.5 w-3.5" />
                </Button>
                <span className="w-12 text-center text-xs font-medium tabular-nums text-foreground select-none">
                  {Math.round(effectiveZoom * 100)}%
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 rounded-l-none text-muted-foreground hover:text-foreground"
                  title="放大"
                  onClick={() => stepZoom(1)}
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={zoomMode === 'fit'}
                className={toolbarToggleClass(zoomMode === 'fit')}
                title="縮放到整張圖都看得見"
                onClick={() => setZoomMode('fit')}
              >
                <Maximize className="h-3.5 w-3.5" />
                符合視窗
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={zoomMode === 'manual' && zoom === 1}
                className={toolbarToggleClass(zoomMode === 'manual' && zoom === 1)}
                title="以原始尺寸顯示（與匯出的 1x 圖片相同）"
                onClick={() => {
                  setZoom(1)
                  setZoomMode('manual')
                }}
              >
                100%
              </Button>
            </div>
          </div>

          {isCalculationSample && (
            <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800 shrink-0">
              <Info className="h-3.5 w-3.5 shrink-0" />
              目前顯示的是範例資料。請在左側上傳 Excel 計算檔，圖表會自動換成檔案中的層級與商品。
            </div>
          )}

          {/* Chart Container */}
          <div
            ref={previewRef}
            onMouseDown={handlePreviewMouseDown}
            className={`preview-canvas flex-1 overflow-auto ${isDraggingPreview ? 'cursor-grabbing select-none' : ''}`}
          >
            <div className="flex min-h-full min-w-full w-max" style={{ padding: PREVIEW_PADDING }}>
              <div
                className="m-auto rounded-lg bg-white shadow-sm ring-1 ring-border overflow-hidden"
                style={{
                  width: chartWidth * effectiveZoom,
                  height: chartHeight * effectiveZoom,
                }}
              >
                <div
                  style={{
                    width: chartWidth,
                    height: chartHeight,
                    transform: `scale(${effectiveZoom})`,
                    transformOrigin: "top left",
                  }}
                >
                  <TriangleChart
                    ref={svgRef}
                    config={config}
                    labelPositions={labelPositions}
                    onLabelPositionChange={setLabelPositions}
                    nodeValuePositions={nodeValuePositions}
                    onNodeValuePositionChange={setNodeValuePositions}
                    onChange={setConfig}
                    showBreakpoints={showBreakpoints}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Status bar */}
          <div className="flex items-center justify-between gap-4 px-4 h-8 border-t border-border bg-card shrink-0 text-[11px] text-muted-foreground">
            <span className="truncate">
              拖曳標籤可移動位置　·　點擊斜邊上的節點可輸入 Breakpoint 金額　·　Ctrl + 滾輪縮放，放大後拖曳空白處可平移
            </span>
            <span className="shrink-0 text-muted-foreground/70">Created by Louis Li</span>
          </div>
        </main>
      </div>
    </div>
  )
}
