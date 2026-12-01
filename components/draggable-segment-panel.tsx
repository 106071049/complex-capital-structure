"use client"

import { Fragment, useState } from "react"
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

// Colour already used by another segment with the same label (same instrument = same colour)
const findColorForLabel = (
  label: string,
  config: ChartConfig,
  exclude: { layerId: string; segmentId: string }
): string | null => {
  const wanted = label.trim().toLowerCase()
  if (!wanted) return null
  for (const layer of config.layers) {
    for (const segment of layer.segments) {
      if (layer.id === exclude.layerId && segment.id === exclude.segmentId) continue
      if (segment.label.trim().toLowerCase() === wanted) {
        return segment.color
      }
    }
  }
  return null
}

// Layers are numbered from the bottom of the triangle up. Names still following the
// default "Layer N" pattern are kept in step with their position; custom names are left alone.
const renumberLayers = (layers: Layer[]): Layer[] =>
  layers.map((layer, index) =>
    /^Layer \d+$/.test(layer.name) ? { ...layer, name: `Layer ${layers.length - index}` } : layer
  )

// First preset colour that no segment uses yet
const pickUnusedColor = (config: ChartConfig): string => {
  const usedColors = new Set<string>()
  config.layers.forEach(layer => {
    layer.segments.forEach(segment => {
      usedColors.add(segment.color.toLowerCase())
    })
  })
  // Prefer the light tints: labels are drawn in black on top of them
  const lightFirst = [...PRESET_COLORS.filter((_, i) => i % 4 >= 2), ...PRESET_COLORS.filter((_, i) => i % 4 < 2)]
  return lightFirst.find(color => !usedColors.has(color.toLowerCase())) ?? '#e5e7eb'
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
  const [editingLayerValue, setEditingLayerValue] = useState<{ [key: string]: string }>({})

  const handleAddLayer = () => {
    // A new layer goes on top of the triangle (the highest number) and takes its share
    // from the layer that was on top, so the total stays the same
    const topLayer = config.layers[0]
    const topPercent = topLayer?.percent || 0
    const newPercent = topLayer ? Math.min(10, Math.round((topPercent / 2) * 10) / 10) : 100

    const defaultSegment: Segment = {
      id: generateId(),
      label: 'Financial Instrument',
      percent: 100,
      color: pickUnusedColor(config)
    }
    const newLayer: Layer = {
      id: generateId(),
      name: `Layer ${config.layers.length + 1}`,
      height: 100,
      percent: newPercent,
      segments: [defaultSegment]
    }
    const existingLayers = config.layers.map((layer, index) =>
      index === 0
        ? { ...layer, percent: Math.max(0, Math.round((topPercent - newPercent) * 10) / 10) }
        : layer
    )
    onChange({ ...config, layers: renumberLayers([newLayer, ...existingLayers]) })
  }

  const handleDeleteLayer = (layerId: string) => {
    if (config.layers.length <= 1) {
      alert('至少需要保留一層')
      return
    }
    const deletedIndex = config.layers.findIndex(l => l.id === layerId)
    if (deletedIndex === -1) return
    const deletedPercent = config.layers[deletedIndex].percent || 0
    const remaining = config.layers.filter(l => l.id !== layerId)
    // Hand the freed share to the neighbouring layer (the one above, or below for the top layer)
    const receiverIndex = Math.max(0, deletedIndex - 1)
    const deletedLayer = config.layers[deletedIndex]
    const newLayers = remaining.map((layer, index) => {
      if (index !== receiverIndex) return layer
      const merged: Layer = { ...layer, percent: Math.round(((layer.percent || 0) + deletedPercent) * 10) / 10 }
      // When the layer above absorbs the deleted one, its lower boundary becomes the deleted
      // layer's lower boundary, so it takes over that breakpoint amount
      if (deletedIndex > 0) {
        if (deletedLayer.value !== undefined) {
          merged.value = deletedLayer.value
        } else {
          delete merged.value
        }
      }
      return merged
    })
    onChange({ ...config, layers: renumberLayers(newLayers) })
  }

  // Breakpoint amount at the boundary below a layer (shown on the chart next to the node)
  const handleUpdateLayerValue = (layerId: string, rawValue: string) => {
    const trimmed = rawValue.replace(/,/g, '').trim()
    const numericValue = parseFloat(trimmed)
    const newLayers = config.layers.map(layer => {
      if (layer.id !== layerId) return layer
      if (trimmed === '' || isNaN(numericValue) || numericValue < 0) {
        const { value: _value, ...rest } = layer
        return rest
      }
      return { ...layer, value: numericValue }
    })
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

    const sourceLayer = config.layers.find(l => l.id === draggedItem.layerId)
    const targetLayer = config.layers.find(l => l.id === targetLayerId)
    const movedSegment = sourceLayer?.segments[draggedItem.segmentIndex]
    if (!sourceLayer || !targetLayer || !movedSegment) return

    let newLayers: Layer[]
    if (sourceLayer.id === targetLayer.id) {
      // Reorder inside one layer: percentages stay as they are
      const segments = sourceLayer.segments.filter((_, i) => i !== draggedItem.segmentIndex)
      const insertIndex = targetIndex !== undefined ? Math.min(targetIndex, segments.length) : segments.length
      segments.splice(insertIndex, 0, movedSegment)
      newLayers = config.layers.map(layer => (layer.id === sourceLayer.id ? { ...layer, segments } : layer))
    } else {
      // Move to another layer: both layers are rescaled back to 100%
      const sourceSegments = sourceLayer.segments.filter((_, i) => i !== draggedItem.segmentIndex)
      // Segment ids only need to be unique inside a layer
      const idTaken = targetLayer.segments.some(seg => seg.id === movedSegment.id)
      const incoming = idTaken ? { ...movedSegment, id: generateId() } : movedSegment
      const targetSegments = [...targetLayer.segments]
      const insertIndex = targetIndex !== undefined ? targetIndex : targetSegments.length
      targetSegments.splice(insertIndex, 0, incoming)
      newLayers = config.layers.map(layer => {
        if (layer.id === sourceLayer.id) return { ...layer, segments: normalizeSegments(sourceSegments) }
        if (layer.id === targetLayer.id) return { ...layer, segments: normalizeSegments(targetSegments) }
        return layer
      })
    }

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
          color: pickUnusedColor(config)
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
    // Changing a colour recolours the same instrument in every layer
    if (field === 'color') {
      const edited = config.layers.find(l => l.id === layerId)?.segments[segmentIndex]
      if (!edited) return
      const editedLabel = edited.label.trim().toLowerCase()
      const newLayers = config.layers.map(layer => ({
        ...layer,
        segments: layer.segments.map((seg, i) => {
          const isEdited = layer.id === layerId && i === segmentIndex
          const sameInstrument = editedLabel !== '' && seg.label.trim().toLowerCase() === editedLabel
          return isEdited || sameInstrument ? { ...seg, color: value as string } : seg
        })
      }))
      onChange({ ...config, layers: newLayers })
      return
    }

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
            // Renaming to an instrument that already exists adopts its colour;
            // otherwise the segment keeps the colour it has
            if (field === 'label') {
              const matchedColor = findColorForLabel(value as string, config, { layerId, segmentId: seg.id })
              return { ...seg, label: value as string, color: matchedColor ?? seg.color }
            }
            return { ...seg, [field]: value } as Segment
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
  const isOverLimit = totalPercent > 100.05
  const isUnderLimit = totalPercent < 99.95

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
            <span className="ml-1.5 font-normal">共 {config.layers.length} 層，編號由底層往上</span>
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
        {isUnderLimit && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            尚有 {(100 - totalPercent).toFixed(1)}% 未分配，圖表會依各層比例放大顯示
          </p>
        )}
      </div>

      {/* Add Layer Button */}
      <Button
        onClick={handleAddLayer}
        className="h-10 w-full border-dashed text-xs text-muted-foreground hover:text-foreground"
        variant="outline"
      >
        <Plus className="h-4 w-4" />
        在頂端新增層級
      </Button>

      {config.layers.map((layer, layerIndex) => {
        const segmentsTotal = layer.segments.reduce((sum, seg) => sum + seg.percent, 0)
        const isSegmentsTotalValid = Math.abs(segmentsTotal - 100) < 0.1

        const isLastLayer = layerIndex === config.layers.length - 1
        // Share of the total that lies below this layer's lower boundary
        const cumulativeBelow = config.layers
          .slice(layerIndex + 1)
          .reduce((sum, l) => sum + (l.percent || 0), 0)

        return (
          <Fragment key={layer.id}>
          <div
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
                {config.layers.length - layerIndex}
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

          {/* Breakpoint between this layer and the next one */}
          {!isLastLayer && (
            <div className="flex items-center gap-2 px-1">
              <div className="h-px w-3 bg-border" />
              <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                Breakpoint
                <span className="ml-1 font-normal tabular-nums">累計 {cumulativeBelow.toFixed(1)}%</span>
              </span>
              <div className="h-px flex-1 bg-border" />
              <input
                type="text"
                inputMode="decimal"
                value={editingLayerValue[layer.id] ?? (layer.value !== undefined ? layer.value.toLocaleString('en-US') : '')}
                onChange={(e) => {
                  setEditingLayerValue({
                    ...editingLayerValue,
                    [layer.id]: e.target.value.replace(/[^0-9.,]/g, '')
                  })
                }}
                onBlur={(e) => {
                  handleUpdateLayerValue(layer.id, e.target.value)
                  const next = { ...editingLayerValue }
                  delete next[layer.id]
                  setEditingLayerValue(next)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur()
                  }
                }}
                placeholder="輸入金額"
                title="此分界點的金額，會顯示在圖上的 Breakpoint 節點旁"
                aria-label={`${layer.name} 下方的 Breakpoint 金額`}
                className="h-7 w-28 shrink-0 rounded-md border border-input bg-background px-2 text-right text-xs tabular-nums text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
            </div>
          )}
          </Fragment>
        )
      })}

    </div>
  )
}
