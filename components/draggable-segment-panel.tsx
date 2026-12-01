"use client"

import { useState } from "react"
import { GripVertical, Trash2, Plus, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ChartConfig, Layer, Segment } from "@/lib/chart-types"
import { generateId } from "@/lib/chart-types"

interface DraggableSegmentPanelProps {
  config: ChartConfig
  onChange: (config: ChartConfig) => void
}

const PRESET_COLORS = [
  "#22c55e", "#4ade80", "#86efac", "#bbf7d0",
  "#3b82f6", "#60a5fa", "#93c5fd", "#bfdbfe",
  "#f97316", "#fb923c", "#fdba74", "#fed7aa",
  "#f59e0b", "#fbbf24", "#fcd34d", "#fde68a",
  "#ef4444", "#f87171", "#fca5a5", "#fecaca",
  "#eab308", "#facc15", "#fde047", "#fef08a",
]

// Helper function to get color for a segment based on its label
const getColorForSegmentLabel = (label: string, config: ChartConfig): string => {
  // First, check if this label already exists in any layer
  for (const layer of config.layers) {
    for (const segment of layer.segments) {
      if (segment.label.toLowerCase() === label.toLowerCase()) {
        return segment.color
      }
    }
  }
  
  // If not found, find the first unused light color
  const usedColors = new Set<string>()
  config.layers.forEach(layer => {
    layer.segments.forEach(segment => {
      usedColors.add(segment.color.toLowerCase())
    })
  })
  
  // Find first unused color from preset colors
  for (const color of PRESET_COLORS) {
    if (!usedColors.has(color.toLowerCase())) {
      return color
    }
  }
  
  // If all preset colors are used, return light gray
  return '#e5e7eb'
}

export function DraggableSegmentPanel({ config, onChange }: DraggableSegmentPanelProps) {
  const [draggedItem, setDraggedItem] = useState<{
    layerId: string
    segmentId: string
    segmentIndex: number
  } | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [editingPercent, setEditingPercent] = useState<{ [key: string]: string }>({})
  const [editingLayerPercent, setEditingLayerPercent] = useState<{ [key: string]: string }>({})

  const handleAddLayer = () => {
    // Use light gray for new products
    const defaultSegment: Segment = {
      id: generateId(),
      label: 'Financial Instrument',
      percent: 100,
      color: '#e5e7eb' // Light gray for new products
    }
    const newLayer: Layer = {
      id: generateId(),
      name: `Layer ${config.layers.length + 1}`,
      height: 100,
      percent: 10, // Default 10% of total triangle area
      segments: [defaultSegment]
    }
    onChange({ ...config, layers: [...config.layers, newLayer] })
  }

  const handleDeleteLayer = (layerId: string) => {
    if (config.layers.length <= 1) {
      alert('至少需要保留一層')
      return
    }
    const newLayers = config.layers.filter(l => l.id !== layerId)
    onChange({ ...config, layers: newLayers })
  }

  const handleUpdateLayerName = (layerId: string, name: string) => {
    const newLayers = config.layers.map(layer => 
      layer.id === layerId ? { ...layer, name } : layer
    )
    onChange({ ...config, layers: newLayers })
  }

  const handleUpdateLayerPercent = (layerId: string, percent: number) => {
    const clampedPercent = Math.max(0, Math.min(100, percent))
    
    // Find the current layer index
    const currentLayerIndex = config.layers.findIndex(l => l.id === layerId)
    if (currentLayerIndex === -1) return
    
    const lastLayerIndex = config.layers.length - 1
    
    // Update layers
    const newLayers = config.layers.map((layer, index) => {
      if (layer.id === layerId) {
        return { ...layer, percent: clampedPercent }
      }
      return layer
    })
    
    // If not editing the last layer, auto-calculate the last layer
    if (currentLayerIndex !== lastLayerIndex) {
      // Calculate sum of all layers except the last one
      const sumExceptLast = newLayers.reduce((sum, layer, index) => {
        return index === lastLayerIndex ? sum : sum + (layer.percent || 0)
      }, 0)
      
      // Set last layer to remaining percentage (only if sum doesn't exceed 100%)
      if (sumExceptLast <= 100) {
        const remainingPercent = Math.max(0, 100 - sumExceptLast)
        newLayers[lastLayerIndex] = {
          ...newLayers[lastLayerIndex],
          percent: remainingPercent
        }
      }
    }
    
    onChange({ ...config, layers: newLayers })
  }

  const handleDragStart = (layerId: string, segmentId: string, segmentIndex: number) => {
    setDraggedItem({ layerId, segmentId, segmentIndex })
    setIsDragging(true)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
  }

  const handleDrop = (targetLayerId: string, targetIndex?: number) => {
    if (!draggedItem) return

    const newLayers = [...config.layers]
    const sourceLayerIndex = newLayers.findIndex(l => l.id === draggedItem.layerId)
    const targetLayerIndex = newLayers.findIndex(l => l.id === targetLayerId)

    if (sourceLayerIndex === -1 || targetLayerIndex === -1) return

    // Remove segment from source layer
    const sourceLayer = newLayers[sourceLayerIndex]
    const [movedSegment] = sourceLayer.segments.splice(draggedItem.segmentIndex, 1)

    // Add segment to target layer
    const targetLayer = newLayers[targetLayerIndex]
    const insertIndex = targetIndex !== undefined ? targetIndex : targetLayer.segments.length
    targetLayer.segments.splice(insertIndex, 0, movedSegment)

    // Normalize percentages for both layers
    sourceLayer.segments = normalizeSegments(sourceLayer.segments)
    targetLayer.segments = normalizeSegments(targetLayer.segments)

    onChange({ ...config, layers: newLayers })
    setDraggedItem(null)
    setIsDragging(false)
  }

  const handleDeleteSegment = (layerId: string, segmentIndex: number) => {
    const newLayers = config.layers.map(layer => {
      if (layer.id === layerId) {
        const newSegments = layer.segments.filter((_, i) => i !== segmentIndex)
        return {
          ...layer,
          segments: normalizeSegments(newSegments)
        }
      }
      return layer
    })
    onChange({ ...config, layers: newLayers })
  }

  const handleAddSegment = (layerId: string) => {
    const newLayers = config.layers.map(layer => {
      if (layer.id === layerId) {
        const newSegmentPercent = 10 // 新產品預設佔 10%
        
        // 計算其他 segments 需要縮減的比例
        const totalExistingPercent = layer.segments.reduce((sum, s) => sum + s.percent, 0)
        const scaleFactor = totalExistingPercent > 0 ? (100 - newSegmentPercent) / totalExistingPercent : 0
        
        // 按比例縮減現有 segments
        const adjustedSegments = layer.segments.map(seg => ({
          ...seg,
          percent: seg.percent * scaleFactor
        }))
        
        const newSegment: Segment = {
          id: generateId(),
          label: `Segment ${layer.segments.length + 1}`,
          percent: newSegmentPercent,
          color: '#e5e7eb' // Light gray for new products
        }
        
        return {
          ...layer,
          segments: [...adjustedSegments, newSegment]
        }
      }
      return layer
    })
    onChange({ ...config, layers: newLayers })
  }

  const handleUpdateSegment = (
    layerId: string,
    segmentIndex: number,
    field: keyof Segment,
    value: string | number
  ) => {
    const newLayers = config.layers.map(layer => {
      if (layer.id === layerId) {
        const lastSegmentIndex = layer.segments.length - 1
        
        let newSegments = layer.segments.map((seg, i) => {
          if (i === segmentIndex) {
            if (field === 'percent') {
              const newPercent = typeof value === 'number' ? value : parseFloat(value as string) || 0
              const clampedPercent = Math.max(0, Math.min(100, newPercent))
              return { ...seg, percent: clampedPercent }
            }
            // If changing label, also update color to match other segments with same label
            if (field === 'label') {
              const newColor = getColorForSegmentLabel(value as string, config)
              return { ...seg, label: value as string, color: newColor }
            }
            return { ...seg, [field]: value }
          }
          return seg
        })
        
        // Intelligent default: if not editing the last segment and field is percent, auto-calculate last segment
        if (field === 'percent' && segmentIndex !== lastSegmentIndex && layer.segments.length > 1) {
          // Calculate sum of all segments except the last one
          const sumExceptLast = newSegments.reduce((sum, seg, i) => {
            return i === lastSegmentIndex ? sum : sum + seg.percent
          }, 0)
          
          // Set last segment to remaining percentage (only if sum doesn't exceed 100%)
          if (sumExceptLast <= 100) {
            const remainingPercent = Math.max(0, 100 - sumExceptLast)
            newSegments[lastSegmentIndex] = {
              ...newSegments[lastSegmentIndex],
              percent: remainingPercent
            }
          }
        }
        
        return { ...layer, segments: newSegments }
      }
      return layer
    })
    onChange({ ...config, layers: newLayers })
  }

  const normalizeSegments = (segments: Segment[]): Segment[] => {
    if (segments.length === 0) return []
    const total = segments.reduce((sum, s) => sum + s.percent, 0)
    if (total === 0) return segments
    return segments.map(s => ({
      ...s,
      percent: (s.percent / total) * 100
    }))
  }

  // Calculate total percentage
  const totalPercent = config.layers.reduce((sum, layer) => sum + (layer.percent || 0), 0)
  const isOverLimit = totalPercent > 100

  const numberInputClass =
    "no-spinner h-8 w-full rounded-md border border-input bg-background pl-2 pr-6 text-right text-xs tabular-nums text-foreground outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"

  return (
    <div className="flex-1 overflow-auto p-3 space-y-3">
      {/* Overview: how the layers add up */}
      <div
        className={`rounded-lg border p-3 ${
          isOverLimit ? 'bg-destructive/5 border-destructive/50' : 'bg-muted/40 border-border'
        }`}
      >
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium text-muted-foreground">
            各層總和
            <span className="ml-1.5 font-normal">共 {config.layers.length} 層</span>
          </span>
          <span
            className={`text-lg font-semibold tabular-nums leading-none ${
              isOverLimit ? 'text-destructive' : 'text-foreground'
            }`}
          >
            {totalPercent.toFixed(1)}%
          </span>
        </div>
        <div className="mt-2.5 flex h-2 w-full gap-px overflow-hidden rounded-full bg-border">
          {config.layers.map((layer, layerIndex) => (
            <div
              key={layer.id}
              title={`${layer.name}：${(layer.percent || 0).toFixed(1)}%`}
              className={isOverLimit ? 'bg-destructive' : 'bg-primary'}
              style={{
                width: `${((layer.percent || 0) / Math.max(totalPercent, 100)) * 100}%`,
                opacity: isOverLimit ? 1 : 1 - (layerIndex % 3) * 0.25,
              }}
            />
          ))}
        </div>
        {isOverLimit && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-destructive">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            總和超過 100%，請調整各層百分比
          </p>
        )}
      </div>

      {config.layers.map((layer, layerIndex) => {
        const segmentsTotal = layer.segments.reduce((sum, seg) => sum + seg.percent, 0)
        const isSegmentsTotalValid = Math.abs(segmentsTotal - 100) < 0.1

        return (
          <div
            key={layer.id}
            className="rounded-lg border border-border bg-card shadow-xs"
            onDragOver={handleDragOver}
            onDrop={(e) => {
              e.preventDefault()
              handleDrop(layer.id)
            }}
          >
            {/* Layer header */}
            <div className="flex items-center gap-2 p-2.5 pb-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-[11px] font-semibold text-primary tabular-nums">
                {layerIndex + 1}
              </span>
              <input
                value={layer.name}
                onChange={(e) => handleUpdateLayerName(layer.id, e.target.value)}
                className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 text-sm font-semibold text-foreground outline-none transition-colors hover:border-input focus-visible:border-ring focus-visible:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/50"
                placeholder="層級名稱"
                aria-label="層級名稱"
              />
              <div className="relative w-[76px] shrink-0" title="此層佔總 BEV 的比例">
                <input
                  type="number"
                  value={editingLayerPercent[layer.id] ?? (layer.percent || 0).toFixed(1)}
                  onChange={(e) => {
                    setEditingLayerPercent({
                      ...editingLayerPercent,
                      [layer.id]: e.target.value
                    })
                  }}
                  onBlur={(e) => {
                    const value = parseFloat(e.target.value)
                    if (!isNaN(value)) {
                      handleUpdateLayerPercent(layer.id, value)
                    }
                    const newEditingLayerPercent = { ...editingLayerPercent }
                    delete newEditingLayerPercent[layer.id]
                    setEditingLayerPercent(newEditingLayerPercent)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur()
                    }
                  }}
                  className={`${numberInputClass} font-semibold`}
                  min="0"
                  max="100"
                  step="0.1"
                  aria-label="佔總 BEV 的比例"
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">%</span>
              </div>
              {config.layers.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleDeleteLayer(layer.id)}
                  className="h-8 w-8 shrink-0 p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  title="刪除此層級"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>

            {/* Composition bar */}
            <div className="px-2.5">
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                {layer.segments.map((segment) => (
                  <div
                    key={segment.id}
                    title={`${segment.label}：${segment.percent.toFixed(1)}%`}
                    style={{
                      width: `${(segment.percent / Math.max(segmentsTotal, 100)) * 100}%`,
                      backgroundColor: segment.color,
                    }}
                  />
                ))}
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>佔總 BEV 的比例 {(layer.percent || 0).toFixed(1)}%</span>
                {layer.segments.length > 0 && (
                  <span
                    className={`flex items-center gap-1 tabular-nums ${
                      isSegmentsTotalValid ? '' : 'font-medium text-destructive'
                    }`}
                  >
                    {!isSegmentsTotalValid && <AlertTriangle className="h-3 w-3" />}
                    商品合計 {segmentsTotal.toFixed(1)}%
                    {!isSegmentsTotalValid && '（應為 100%）'}
                  </span>
                )}
              </div>
            </div>

            {/* Segments */}
            <div className="mt-1.5 px-1.5 pb-1.5">
              {layer.segments.map((segment, segIndex) => {
                const isBeingDragged = draggedItem?.segmentId === segment.id
                return (
                  <div
                    key={segment.id}
                    onDragOver={handleDragOver}
                    onDrop={(e) => {
                      e.stopPropagation()
                      handleDrop(layer.id, segIndex)
                    }}
                    className={`group flex items-center gap-1.5 rounded-md border px-1 py-1 transition-all duration-150 ${
                      isBeingDragged ? 'opacity-40' : 'opacity-100'
                    } ${
                      isDragging && !isBeingDragged
                        ? 'border-dashed border-primary/40'
                        : 'border-transparent hover:bg-muted/60'
                    }`}
                  >
                    <div
                      draggable
                      onDragStart={() => handleDragStart(layer.id, segment.id, segIndex)}
                      onDragEnd={() => setIsDragging(false)}
                      className="flex h-8 w-4 shrink-0 cursor-grab items-center justify-center text-muted-foreground/50 transition-colors hover:text-foreground active:cursor-grabbing"
                      title="拖曳以調整順序或移到其他層級"
                    >
                      <GripVertical className="h-4 w-4" />
                    </div>

                    {/* Color swatch doubles as the color picker */}
                    <label
                      className="relative h-6 w-6 shrink-0 cursor-pointer overflow-hidden rounded-md border border-black/15 transition-shadow focus-within:ring-[3px] focus-within:ring-ring/50 hover:ring-2 hover:ring-ring/30"
                      style={{ backgroundColor: segment.color }}
                      title="點擊更改顏色"
                    >
                      <input
                        type="color"
                        value={segment.color || '#000000'}
                        onChange={(e) => handleUpdateSegment(layer.id, segIndex, 'color', e.target.value)}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        aria-label="顏色"
                      />
                    </label>

                    <input
                      value={segment.label}
                      onChange={(e) => handleUpdateSegment(layer.id, segIndex, 'label', e.target.value)}
                      className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground group-hover:border-input focus-visible:border-ring focus-visible:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      placeholder="輸入金融商品名稱..."
                      aria-label="金融商品名稱"
                    />

                    <div className="relative w-[76px] shrink-0">
                      <input
                        type="number"
                        value={editingPercent[`${layer.id}-${segment.id}`] ?? segment.percent.toFixed(1)}
                        onChange={(e) => {
                          setEditingPercent({
                            ...editingPercent,
                            [`${layer.id}-${segment.id}`]: e.target.value
                          })
                        }}
                        onBlur={(e) => {
                          const value = parseFloat(e.target.value)
                          if (!isNaN(value)) {
                            handleUpdateSegment(layer.id, segIndex, 'percent', value)
                          }
                          const newEditingPercent = { ...editingPercent }
                          delete newEditingPercent[`${layer.id}-${segment.id}`]
                          setEditingPercent(newEditingPercent)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur()
                          }
                        }}
                        className={numberInputClass}
                        min="0"
                        max="100"
                        step="0.1"
                        aria-label="商品佔此層的比例"
                      />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">%</span>
                    </div>

                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeleteSegment(layer.id, segIndex)}
                      className="h-8 w-8 shrink-0 p-0 text-muted-foreground/60 hover:bg-destructive/10 hover:text-destructive"
                      title="刪除此商品"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )
              })}

              {layer.segments.length === 0 && (
                <div className="mx-1 rounded-md border border-dashed border-border py-4 text-center text-xs text-muted-foreground">
                  把商品拖曳到這裡，或點擊下方新增
                </div>
              )}

              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleAddSegment(layer.id)}
                className="mt-0.5 h-8 w-full justify-start gap-1.5 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" />
                新增金融商品
              </Button>
            </div>
          </div>
        )
      })}

      {/* Add Layer Button */}
      <Button
        onClick={handleAddLayer}
        className="h-10 w-full border-dashed text-xs text-muted-foreground hover:text-foreground"
        variant="outline"
      >
        <Plus className="h-4 w-4" />
        新增層級
      </Button>
    </div>
  )
}
