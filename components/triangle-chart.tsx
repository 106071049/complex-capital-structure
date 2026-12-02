"use client"

import { forwardRef, useMemo, useState } from "react"
import { toast } from "sonner"
import type { ChartConfig } from "@/lib/chart-types"
import { JSX } from "react" // Import JSX to fix the undeclared variable error

interface TriangleChartProps {
  config: ChartConfig
  scale?: number
  labelPositions?: Record<string, { x: number; y: number }>
  onLabelPositionChange?: (positions: Record<string, { x: number; y: number }>) => void
  nodeValuePositions?: Record<string, { x: number; y: number }>
  onNodeValuePositionChange?: (positions: Record<string, { x: number; y: number }>) => void
  onChange?: (config: ChartConfig) => void
  showBreakpoints?: boolean
}

export const TriangleChart = forwardRef<SVGSVGElement, TriangleChartProps>(
  function TriangleChart({ config, scale = 1, labelPositions = {}, onLabelPositionChange, nodeValuePositions = {}, onNodeValuePositionChange, onChange, showBreakpoints = true }, ref) {
    const [draggedLabel, setDraggedLabel] = useState<string | null>(null)
    const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 })
    const [hoveredSegment, setHoveredSegment] = useState<string | null>(null)
    const [hoveredNode, setHoveredNode] = useState<string | null>(null)
    const [draggedNodeValue, setDraggedNodeValue] = useState<string | null>(null)
    const [editingNode, setEditingNode] = useState<string | null>(null)
    const [editingValue, setEditingValue] = useState<string>('')
    const { canvas, axes, fan, layers, legend, typography } = config
    const fontSize = typography?.fontSize ?? 14
    const fontFamily = typography?.fontFamily ?? "Arial, sans-serif"

    const displayMode = config.displayMode || "normal"
    const heightMultiplier = displayMode === "tall" ? 2.5 : 1

    const scaledWidth = canvas.width * scale
    const scaledHeight = canvas.height * heightMultiplier * scale

    // Calculate the fan geometry
    const geometry = useMemo(() => {

      const padding = { left: 60, right: legend.enabled ? 280 : 40, top: 40, bottom: 60 }
      const chartWidth = canvas.width - padding.left - padding.right
      const baseChartHeight = canvas.height - padding.top - padding.bottom
      const chartHeight = baseChartHeight * heightMultiplier

      // Fan start and end points
      const startX = padding.left + (fan.start.mode === "auto" ? 0 : fan.start.x - padding.left)
      // Adjust startY so triangle base aligns with X-axis (which is at startY + 20)
      const startY = padding.top + chartHeight - 20
      const endX = padding.left + chartWidth
      const endY = padding.top

      // Calculate total height of all layers
      // Use percent if available, otherwise fall back to height
      const hasPercents = layers.some(layer => layer.percent !== undefined)
      const totalLayerHeight = hasPercents
        ? layers.reduce((sum, layer) => sum + (layer.percent || 0), 0)
        : layers.reduce((sum, layer) => sum + layer.height, 0)

      // Calculate layer boundaries on the right edge
      const layerBoundaries: { top: number; bottom: number; layer: typeof layers[0] }[] = []
      let currentY = endY

      layers.forEach((layer) => {
        const layerValue = hasPercents ? (layer.percent || 0) : layer.height
        const layerHeightRatio = layerValue / totalLayerHeight
        const layerHeight = (startY - endY) * layerHeightRatio
        layerBoundaries.push({
          top: currentY,
          bottom: currentY + layerHeight,
          layer,
        })
        currentY += layerHeight
      })

      return {
        padding,
        chartWidth,
        chartHeight,
        startX,
        startY,
        endX,
        endY,
        layerBoundaries,
        heightMultiplier,
      }
    }, [canvas, fan, layers, legend, config.displayMode])

    // Function to find intersection point on the sloped edge
    const getLeftEdgeX = (y: number) => {
      const { startX, startY, endX, endY } = geometry
      const t = (y - startY) / (endY - startY)
      return startX + t * (endX - startX)
    }

    // Format number with thousand separators
    const formatNumber = (num: number): string => {
      return num.toLocaleString('en-US')
    }

    // Parse formatted number string to number (handles "1000", "50%", and "1000 (50%)" formats)
    const parseFormattedNumber = (str: string, topValue?: number): number => {
      const trimmed = str.trim()

      // Check if input has format "number (percentage%)" - extract the number part before parenthesis
      const parenMatch = trimmed.match(/^([0-9,]+)\s*\(/)
      if (parenMatch) {
        const numberPart = parenMatch[1]
        const withoutCommas = numberPart.replace(/,/g, '')
        const result = parseFloat(withoutCommas) || 0
        return result
      }

      // Check if input is a percentage only
      if (trimmed.includes('%') && !trimmed.includes('(')) {
        const percentValue = parseFloat(trimmed.replace(/%/g, '').replace(/,/g, ''))
        if (isNaN(percentValue)) return 0

        // Convert percentage to actual value based on top layer value
        if (topValue && topValue > 0) {
          return (percentValue / 100) * topValue
        }
        return 0
      }

      // Regular number input
      const result = parseFloat(trimmed.replace(/,/g, '')) || 0
      return result
    }

    // Handle node click to start editing
    const handleNodeClick = (layerId: string, currentValue?: number, cumulativePercent?: number) => {
      setEditingNode(layerId)
      // If cumulativePercent is provided (calculation file mode), show full format
      if (cumulativePercent !== undefined && currentValue !== undefined) {
        setEditingValue(`${formatNumber(currentValue)} (${cumulativePercent.toFixed(2)}%)`)
      } else {
        setEditingValue(currentValue ? formatNumber(currentValue) : '')
      }
    }

    // Handle value update
    const handleValueUpdate = (layerId: string, value: string) => {
      if (!onChange) return

      const editedLayer = layers.find((layer) => layer.id === layerId)

      // Total value (100%), known when a layer carries both a cumulative amount and percentage
      const referenceLayer = layers.find(
        (layer) => layer.cumulativeAmount !== undefined && layer.cumulativePercent !== undefined && layer.cumulativePercent > 0
      )
      const totalValue = referenceLayer
        ? ((referenceLayer.cumulativeAmount as number) / (referenceLayer.cumulativePercent as number)) * 100
        : undefined

      const trimmedValue = value.trim()
      const isPercentOnly = trimmedValue.includes('%') && !trimmedValue.includes('(')
      if (isPercentOnly && !totalValue) {
        toast.error('無法以百分比換算金額', {
          description: '目前沒有總金額可供換算，請直接輸入金額',
          duration: 4000,
        })
        setEditingNode(null)
        setEditingValue('')
        return
      }

      // Emptying the field removes the breakpoint amount
      if (trimmedValue === '') {
        onChange({
          ...config,
          layers: layers.map((layer) => {
            if (layer.id !== layerId) return layer
            const { value: _value, cumulativeAmount: _amount, ...rest } = layer
            return editedLayer?.cumulativePercent !== undefined ? { ...rest, cumulativePercent: layer.cumulativePercent } : rest
          }),
        })
        setEditingNode(null)
        setEditingValue('')
        return
      }

      const numericValue = parseFormattedNumber(value, totalValue)

      // "1,200 (30%)": the percentage in parentheses overrides the stored cumulative percentage
      const percentMatch = trimmedValue.match(/\(\s*([0-9.,]+)\s*%?\s*\)/)
      const typedPercent = percentMatch ? parseFloat(percentMatch[1].replace(/,/g, '')) : NaN
      let nextCumulativePercent = editedLayer?.cumulativePercent
      if (nextCumulativePercent !== undefined) {
        if (!isNaN(typedPercent)) {
          nextCumulativePercent = typedPercent
        } else if (isPercentOnly) {
          nextCumulativePercent = parseFloat(trimmedValue.replace(/[%,]/g, ''))
        }
      }

      // Only validate that value cannot be negative
      if (numericValue < 0) {
        toast.error('數值驗證失敗', {
          description: `輸入值 (${formatNumber(numericValue)}) 不能小於 0`,
          duration: 4000,
        })
        setEditingNode(null)
        setEditingValue('')
        return
      }

      // No validation for low-to-high order - allow free editing
      const updatedLayers = layers.map(layer => {
        if (layer.id === layerId) {
          // Update both value and cumulativeAmount (for calculation file mode)
          return {
            ...layer,
            value: numericValue,
            cumulativeAmount: numericValue,
            ...(nextCumulativePercent !== undefined ? { cumulativePercent: nextCumulativePercent } : {})
          }
        }
        return layer
      })

      onChange({
        ...config,
        layers: updatedLayers
      })

      setEditingNode(null)
      setEditingValue('')
    }

    // Render a layer with its segments
    const renderLayer = (
      layerData: { top: number; bottom: number; layer: typeof layers[0] },
      index: number
    ) => {
      const { layer, top, bottom } = layerData
      const { endX } = geometry

      // Layer's bottom-left corner (origin point for this layer)
      const layerOriginX = getLeftEdgeX(bottom)
      const layerOriginY = bottom

      // Layer's top-left and top-right corners
      const layerTopLeftX = getLeftEdgeX(top)
      const layerTopLeftY = top
      const layerTopRightX = endX
      const layerTopRightY = top
      const layerBottomRightX = endX
      const layerBottomRightY = bottom

      // Calculate the width and height of the layer
      const topWidth = layerTopRightX - layerTopLeftX
      const bottomWidth = layerBottomRightX - layerOriginX
      const layerHeight = layerOriginY - layerTopLeftY

      // Helper function to calculate ratio for area-based distribution
      // This calculates the position t such that the cumulative area from origin
      // to t equals the target percentage of the total layer area
      const calculateRatioForArea = (cumulativeAreaPercent: number): number => {
        if (cumulativeAreaPercent <= 0) return 0
        if (cumulativeAreaPercent >= 1) return 1

        // Total trapezoid area:
        const totalArea = 0.5 * layerHeight * (topWidth + bottomWidth)
        const targetArea = cumulativeAreaPercent * totalArea

        // The area calculation depends on whether we're still on the top edge (t <= 1)
        // or have extended to the right edge (t > 1)

        // First, calculate the maximum area we can get from just the top edge (when t = 1)
        const maxTopEdgeArea = 0.5 * layerHeight * topWidth

        if (targetArea <= maxTopEdgeArea) {
          // We're still on the top edge, use simple formula
          // A(t) = 0.5 * layerHeight * topWidth * t
          // Solve for t: t = targetArea / (0.5 * layerHeight * topWidth)
          const ratio = targetArea / maxTopEdgeArea
          return ratio
        } else {
          // We've filled the top edge and need to extend to the right edge
          // The area beyond the top edge forms a quadrilateral
          // We need to find the position s along the right edge (0 <= s <= 1)
          // such that the total area equals targetArea

          // Area = maxTopEdgeArea + area of quadrilateral on right edge
          // Quadrilateral vertices: top-right corner, point at s on right edge, origin, top-left corner
          // But this is getting complex. Let's use a different approach.

          // Actually, we should return a value > 1 to indicate we're on the right edge
          // and handle this in the drawing logic
          const remainingArea = targetArea - maxTopEdgeArea

          // The remaining area is along the right edge
          // This forms a triangle from origin to top-right to point on right edge
          // Area of this triangle = 0.5 * bottomWidth * (layerHeight * s)
          // where s is the ratio along the right edge

          // Solve: 0.5 * bottomWidth * layerHeight * s = remainingArea
          const s = remainingArea / (0.5 * bottomWidth * layerHeight)

          // Return 1 + s to indicate we're on the right edge
          return 1.0 + Math.min(1.0, s)
        }
      }

      // Calculate segment boundaries
      let currentPercent = 0
      const segmentPolygons: JSX.Element[] = []
      const segmentLabels: JSX.Element[] = []

      layer.segments.forEach((segment, segIndex) => {
        // Calculate the percentage range for this segment
        const startPercent = currentPercent / 100
        const endPercent = (currentPercent + segment.percent) / 100

        // Calculate the ratio for area-based distribution
        const startRatio = calculateRatioForArea(startPercent)
        let endRatio = calculateRatioForArea(endPercent)

        // For the last segment, ensure it extends to the bottom-right corner
        if (segIndex === layer.segments.length - 1) {
          endRatio = 2.0 // 2.0 means bottom of right edge
        }

        // Verify the area calculation (for debugging)
        const calculateActualArea = (ratio: number): number => {
          if (ratio <= 1.0) {
            return 0.5 * layerHeight * topWidth * ratio
          } else {
            const maxTopEdgeArea = 0.5 * layerHeight * topWidth
            const s = ratio - 1.0
            const rightEdgeArea = 0.5 * bottomWidth * layerHeight * s
            return maxTopEdgeArea + rightEdgeArea
          }
        }

        const startArea = calculateActualArea(startRatio)
        const endArea = calculateActualArea(endRatio)
        const debugSegmentArea = endArea - startArea
        const totalArea = 0.5 * layerHeight * (topWidth + bottomWidth)
        const actualPercent = (debugSegmentArea / totalArea) * 100


        // Calculate points based on ratio values
        // If ratio <= 1: point is on top edge
        // If ratio > 1: point is on right edge, with (ratio - 1) being the position along right edge

        let startPoint: { x: number; y: number }
        let endPoint: { x: number; y: number }

        if (startRatio <= 1.0) {
          // Start point is on top edge
          startPoint = {
            x: layerTopLeftX + topWidth * startRatio,
            y: layerTopLeftY
          }
        } else {
          // Start point is on right edge
          const s = startRatio - 1.0
          startPoint = {
            x: layerTopRightX,
            y: layerTopRightY + layerHeight * s
          }
        }

        if (endRatio <= 1.0) {
          // End point is on top edge
          endPoint = {
            x: layerTopLeftX + topWidth * endRatio,
            y: layerTopLeftY
          }
        } else {
          // End point is on right edge
          const s = endRatio - 1.0
          endPoint = {
            x: layerTopRightX,
            y: layerTopRightY + layerHeight * s
          }
        }

        // Create polygon points based on segment position
        let points: string

        if (startRatio <= 1.0 && endRatio <= 1.0) {
          // Both points on top edge - simple triangle
          points = [
            `${layerOriginX},${layerOriginY}`,
            `${startPoint.x},${startPoint.y}`,
            `${endPoint.x},${endPoint.y}`,
          ].join(" ")
        } else if (startRatio <= 1.0 && endRatio > 1.0) {
          // Start on top edge, end on right edge - quadrilateral
          points = [
            `${layerOriginX},${layerOriginY}`,
            `${startPoint.x},${startPoint.y}`,
            `${layerTopRightX},${layerTopRightY}`, // Top-right corner
            `${endPoint.x},${endPoint.y}`,
          ].join(" ")
        } else {
          // Both on right edge - triangle
          points = [
            `${layerOriginX},${layerOriginY}`,
            `${startPoint.x},${startPoint.y}`,
            `${endPoint.x},${endPoint.y}`,
          ].join(" ")
        }

        // Calculate center for label (original position)
        // Use proper centroid calculation based on polygon shape
        let centerX: number
        let centerY: number

        if (startRatio <= 1.0 && endRatio <= 1.0) {
          // Triangle: simple average of three points
          centerX = (layerOriginX + startPoint.x + endPoint.x) / 3
          centerY = (layerOriginY + startPoint.y + endPoint.y) / 3
        } else if (startRatio <= 1.0 && endRatio > 1.0) {
          // Quadrilateral: average of four points
          centerX = (layerOriginX + startPoint.x + layerTopRightX + endPoint.x) / 4
          centerY = (layerOriginY + startPoint.y + layerTopRightY + endPoint.y) / 4
        } else {
          // Triangle on right edge: average of three points
          centerX = (layerOriginX + startPoint.x + endPoint.x) / 3
          centerY = (layerOriginY + startPoint.y + endPoint.y) / 3
        }

        // The centroid of a narrow segment often sits where the segment is thinner than
        // its label, so the text spills over the borders. If the label does not fit at
        // the centroid, move it to the closest spot inside the segment where it does.
        {
          const vertices = points.split(" ").map((p) => {
            const [x, y] = p.split(",").map(Number)
            return { x, y }
          })
          const labelFontSize = fontSize * 0.85
          const labelText = segment.label || ""
          const percentText = `${segment.percent.toFixed(2)}%`
          // Rough text width: CJK glyphs are about 1em wide, Latin glyphs about 0.55em
          const estimateWidth = (text: string, size: number) =>
            Array.from(text).reduce((sum, ch) => sum + ((ch.codePointAt(0) ?? 0) > 0x2e7f ? 1 : 0.55) * size, 0)
          const halfWidth = Math.max(estimateWidth(labelText, labelFontSize), estimateWidth(percentText, fontSize * 0.7)) / 2 + 4
          // The label is two lines: the name is centred on labelY, the percentage sits below it
          const above = labelFontSize * 0.5
          const below = labelFontSize * 1.2 + fontSize * 0.3

          // Horizontal extent of the (convex) segment polygon at a given y
          const spanAt = (y: number): [number, number] | null => {
            let min = Infinity
            let max = -Infinity
            for (let i = 0; i < vertices.length; i++) {
              const a = vertices[i]
              const b = vertices[(i + 1) % vertices.length]
              if ((a.y - y) * (b.y - y) > 0) continue
              if (a.y === b.y) {
                min = Math.min(min, a.x, b.x)
                max = Math.max(max, a.x, b.x)
              } else {
                const x = a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)
                min = Math.min(min, x)
                max = Math.max(max, x)
              }
            }
            return min <= max ? [min, max] : null
          }
          // Horizontal extent that is inside the segment for the label's whole height
          const bandAt = (y: number): [number, number] | null => {
            const top = spanAt(y - above)
            const bottom = spanAt(y + below)
            if (!top || !bottom) return null
            return [Math.max(top[0], bottom[0]), Math.min(top[1], bottom[1])]
          }

          const centroidBand = bandAt(centerY)
          const fitsAtCentroid =
            centroidBand && centerX - halfWidth >= centroidBand[0] && centerX + halfWidth <= centroidBand[1]
          if (!fitsAtCentroid) {
            const minY = Math.min(...vertices.map((v) => v.y))
            const maxY = Math.max(...vertices.map((v) => v.y))
            let bestFit: { x: number; y: number; distance: number } | null = null
            let widest: { x: number; y: number; width: number } | null = null
            const steps = 60
            for (let i = 0; i <= steps; i++) {
              const y = minY + above + ((maxY - below - (minY + above)) * i) / steps
              const band = bandAt(y)
              if (!band) continue
              const width = band[1] - band[0]
              if (!widest || width > widest.width) widest = { x: (band[0] + band[1]) / 2, y, width }
              if (width < halfWidth * 2) continue
              const x = Math.max(band[0] + halfWidth, Math.min(band[1] - halfWidth, centerX))
              const distance = Math.hypot(x - centerX, y - centerY)
              if (!bestFit || distance < bestFit.distance) bestFit = { x, y, distance }
            }
            // Prefer the nearest spot where the label fits; otherwise use the roomiest spot
            const target = bestFit ?? (widest && widest.width > 0 ? widest : null)
            if (target) {
              centerX = target.x
              centerY = target.y
            }
          }
        }

        // Get custom label position if exists
        const labelKey = `${layer.id}-${segment.id}`
        const customPos = labelPositions[labelKey]
        const hasCustomPosition = !!customPos

        // White text on dark fills, as long as the label still sits on its own segment
        const hex = /^#([0-9a-f]{6})$/i.exec(segment.color || '')
        const luminance = hex
          ? (0.299 * parseInt(hex[1].slice(0, 2), 16) + 0.587 * parseInt(hex[1].slice(2, 4), 16) + 0.114 * parseInt(hex[1].slice(4, 6), 16)) / 255
          : 1
        const labelFill = !hasCustomPosition && luminance < 0.5 ? '#ffffff' : '#111111'

        // Use custom position or default position
        const labelX = customPos?.x ?? centerX
        const labelY = customPos?.y ?? centerY

        // Handle label dragging
        const handleLabelMouseDown = (e: React.MouseEvent<SVGGElement>) => {
          if (!onLabelPositionChange) return
          e.stopPropagation()
          setDraggedLabel(labelKey)

          const svg = (e.target as SVGElement).ownerSVGElement
          if (!svg) return

          const pt = svg.createSVGPoint()
          pt.x = e.clientX
          pt.y = e.clientY
          const svgP = pt.matrixTransform(svg.getScreenCTM()?.inverse())

          setDragOffset({
            x: svgP.x - labelX,
            y: svgP.y - labelY
          })
        }

        const isHovered = hoveredSegment === labelKey

        // Push polygon to array
        segmentPolygons.push(
          <polygon
            key={`${layer.id}-${segment.id}-${segIndex}-poly`}
            points={points}
            fill={segment.color}
            stroke="#000000"
            strokeWidth={isHovered ? fan.innerStrokeWidth * 2 : fan.innerStrokeWidth}
            style={{
              filter: isHovered ? 'brightness(1.15) drop-shadow(0 2px 4px rgba(0,0,0,0.2))' : 'none',
              transition: 'all 0.2s ease',
              cursor: 'pointer'
            }}
            onMouseEnter={() => setHoveredSegment(labelKey)}
            onMouseLeave={() => setHoveredSegment(null)}
          />
        )

        // Push label to separate array (will be rendered on top)
        // Check if label should be hidden based on percentage threshold
        const hideLabelsBelow = config.hideLabelsBelow || 0
        const shouldShowLabel = segment.label && segment.percent >= hideLabelsBelow

        if (shouldShowLabel) {
          segmentLabels.push(
            <g
              key={labelKey}
              onMouseEnter={() => setHoveredSegment(labelKey)}
              onMouseLeave={() => setHoveredSegment(null)}
            >
              {/* Draggable label */}
              <g
                onMouseDown={handleLabelMouseDown}
                style={{
                  cursor: onLabelPositionChange ? 'move' : 'default',
                  transform: (isHovered && !draggedLabel) ? 'scale(1.05)' : 'scale(1)',
                  transformOrigin: `${labelX}px ${labelY}px`,
                  transition: draggedLabel === labelKey ? 'none' : 'transform 0.15s ease',
                  willChange: 'transform'
                }}
              >
                {/* Leader line when label is moved (render first, behind text) */}
                {(() => {
                  // Calculate the direction vector from center to label
                  const dx = labelX - centerX
                  const dy = labelY - centerY
                  const distance = Math.sqrt(dx * dx + dy * dy)

                  // Only show leader line if label has been moved significantly (more than 10 pixels from center)
                  if (distance < 10) return null

                  // Stop the line before reaching the text (leave a gap)
                  const gap = (isHovered && !draggedLabel) ? 40 : 35
                  const ratio = distance > gap ? (distance - gap) / distance : 0

                  // Calculate the end point of the line (before the text)
                  const lineEndX = centerX + dx * ratio
                  const lineEndY = centerY + dy * ratio

                  return (
                    <line
                      x1={centerX}
                      y1={centerY}
                      x2={lineEndX}
                      y2={lineEndY}
                      stroke="#000000"
                      strokeWidth={(isHovered && !draggedLabel) ? 1.5 : 1}
                      strokeDasharray="4 2"
                      opacity={(isHovered && !draggedLabel) ? 0.7 : 0.5}
                      style={{ transition: draggedLabel === labelKey ? 'none' : 'all 0.15s ease' }}
                    />
                  )
                })()}
                {/* Background for better readability on hover */}
                {(isHovered && !draggedLabel) && (
                  <rect
                    x={labelX - 40}
                    y={labelY - 12}
                    width={80}
                    height={30}
                    fill={segment.color}
                    opacity={0.9}
                    rx={4}
                    style={{
                      filter: 'brightness(1.2) drop-shadow(0 1px 3px rgba(0,0,0,0.1))',
                      pointerEvents: 'none'
                    }}
                  />
                )}
                <text
                  x={labelX}
                  y={labelY}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="font-medium"
                  fill={labelFill}
                  style={{
                    fontSize: fontSize * 0.85,
                    fontFamily: fontFamily,
                    fontWeight: (isHovered && !draggedLabel) ? 600 : 500,
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                    MozUserSelect: 'none',
                    msUserSelect: 'none',
                    transition: draggedLabel === labelKey ? 'none' : 'font-weight 0.15s ease'
                  }}
                >
                  {segment.label}
                  <tspan x={labelX} dy="1.2em" style={{ fontSize: fontSize * 0.7, fontFamily: fontFamily, userSelect: 'none' }}>
                    {segment.percent.toFixed(2)}%
                  </tspan>
                </text>
              </g>
            </g>
          )
        }

        // Push dotted separator
        if (fan.showDottedSeparators && segIndex < layer.segments.length - 1) {
          segmentPolygons.push(
            <line
              key={`${layer.id}-${segment.id}-${segIndex}-separator`}
              x1={layerOriginX}
              y1={layerOriginY}
              x2={endPoint.x}
              y2={endPoint.y}
              stroke="#000000"
              strokeWidth={1}
              strokeDasharray="4 2"
              opacity={0.5}
            />
          )
        }

        currentPercent += segment.percent
      })

      return (
        <g key={layer.id}>
          {/* Render polygons and separators first */}
          {segmentPolygons}
          {/* Layer separator line */}
          {index < layers.length - 1 && (
            <line
              x1={getLeftEdgeX(bottom)}
              y1={bottom}
              x2={endX}
              y2={bottom}
              stroke="#000000"
              strokeWidth={fan.innerStrokeWidth}
            />
          )}
          {/* Render labels on top */}
          {segmentLabels}
        </g>
      )
    }

    // Render legend
    const renderLegend = () => {
      if (!legend.enabled) return null

      const legendX = geometry.endX + 20
      let legendY = geometry.endY

      const items: JSX.Element[] = []

      // Listed in numbering order: the bottom layer (Layer 1) first
      const legendLayers = layers.map((layer, layerIndex) => ({ layer, layerIndex })).reverse()
      legendLayers.forEach(({ layer, layerIndex }, legendIndex) => {
        // Layers without any labelled segment (e.g. the empty top layer generated in
        // calculation file mode) have nothing to show in the legend
        if (!layer.segments.some((segment) => segment.label)) {
          return
        }

        const displayLayerName = layer.name || `Layer ${layers.length - layerIndex}`

        items.push(
          <text
            key={`legend-title-${layer.id}`}
            x={legendX}
            y={legendY}
            className="fill-foreground font-semibold"
            style={{ fontSize: fontSize * 0.85, fontFamily: fontFamily }}
          >
            {displayLayerName}
          </text>
        )
        legendY += 18

        layer.segments.forEach((segment) => {
          // Skip empty labels
          if (!segment.label) {
            return
          }

          items.push(
            <g key={`legend-${layer.id}-${segment.id}`}>
              <rect x={legendX} y={legendY - 10} width={12} height={12} fill={segment.color} rx={2} />
              <text x={legendX + 18} y={legendY} className="fill-muted-foreground" style={{ fontSize: fontSize * 0.75, fontFamily: fontFamily }}>
                {segment.label}: {segment.percent.toFixed(2)}%
              </text>
            </g>
          )
          legendY += 16
        })

        if (legendIndex < legendLayers.length - 1) {
          legendY += 10
        }
      })

      return <g>{items}</g>
    }

    const viewBoxHeight = canvas.height * heightMultiplier

    return (
      <svg
        ref={ref}
        viewBox={`0 0 ${canvas.width} ${viewBoxHeight}`}
        width={scaledWidth}
        height={scaledHeight}
        className="bg-background"
        onMouseMove={(e) => {
          if (draggedLabel) {
            const svg = e.currentTarget
            const pt = svg.createSVGPoint()
            pt.x = e.clientX
            pt.y = e.clientY
            const svgP = pt.matrixTransform(svg.getScreenCTM()?.inverse())

            if (onLabelPositionChange) {
              onLabelPositionChange({
                ...labelPositions,
                [draggedLabel]: {
                  x: svgP.x - dragOffset.x,
                  y: svgP.y - dragOffset.y
                }
              })
            }
          } else if (draggedNodeValue) {
            const svg = e.currentTarget
            const pt = svg.createSVGPoint()
            pt.x = e.clientX
            pt.y = e.clientY
            const svgP = pt.matrixTransform(svg.getScreenCTM()?.inverse())

            if (onNodeValuePositionChange) {
              onNodeValuePositionChange({
                ...nodeValuePositions,
                [draggedNodeValue]: {
                  x: svgP.x - dragOffset.x,
                  y: svgP.y - dragOffset.y
                }
              })
            }
          }
        }}
        onMouseUp={() => {
          setDraggedLabel(null)
          setDraggedNodeValue(null)
        }}
        onMouseLeave={() => {
          setDraggedLabel(null)
          setDraggedNodeValue(null)
        }}
      >
        {/* Background */}
        <rect
          width={canvas.width}
          height={viewBoxHeight}
          fill="transparent"
          data-chart-background="true"
        />

        {/* Main content group */}
        <g>

        {/* Axes - L-shaped connected axes */}
        {(axes.showY || axes.showX) && (
          <g>
            {/* Y-axis (vertical) */}
            {axes.showY && (
              <>
                <line
                  x1={geometry.startX}
                  y1={geometry.startY}
                  x2={geometry.startX}
                  y2={geometry.endY - 20}
                  stroke="#000000"
                  strokeWidth={2}
                  markerEnd="url(#arrowhead)"
                />
                <text
                  x={geometry.startX - 15}
                  y={(geometry.startY + geometry.endY) / 2}
                  textAnchor="middle"
                  fill="#666666"
                  fontSize={fontSize}
                  fontFamily={fontFamily}
                  fontWeight="500"
                  transform={`rotate(-90, ${geometry.startX - 15}, ${(geometry.startY + geometry.endY) / 2})`}
                >
                  Value
                </text>
              </>
            )}

            {/* X-axis (horizontal) */}
            {axes.showX && (
              <>
                <line
                  x1={geometry.startX}
                  y1={geometry.startY}
                  x2={geometry.endX + 40}
                  y2={geometry.startY}
                  stroke="#000000"
                  strokeWidth={2}
                  markerEnd="url(#arrowhead)"
                />
                <text
                  x={(geometry.padding.left + geometry.endX) / 2}
                  y={geometry.startY + 25}
                  textAnchor="middle"
                  fill="#666666"
                  fontSize={fontSize}
                  fontFamily={fontFamily}
                  fontWeight="500"
                >
                  Proceeds
                </text>
              </>
            )}
          </g>
        )}

        {/* Arrow marker definition */}
        <defs>
          <marker
            id="arrowhead"
            markerWidth="10"
            markerHeight="7"
            refX="9"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 10 3.5, 0 7" fill="var(--foreground)" />
          </marker>
        </defs>

        {/* Fan layers */}
        {fan.enabled && (
          <g>
            {geometry.layerBoundaries.map((layerData, index) => renderLayer(layerData, index))}

            {/* Outer border - sloped edge */}
            <line
              x1={geometry.startX}
              y1={geometry.startY}
              x2={geometry.endX}
              y2={geometry.endY}
              stroke="#000000"
              strokeWidth={fan.outerStrokeWidth}
            />

            {/* Outer border - right edge */}
            <line
              x1={geometry.endX}
              y1={geometry.endY}
              x2={geometry.endX}
              y2={geometry.startY}
              stroke="#000000"
              strokeWidth={fan.outerStrokeWidth}
            />

            {/* Outer border - bottom edge */}
            <line
              x1={geometry.startX}
              y1={geometry.startY}
              x2={geometry.endX}
              y2={geometry.startY}
              stroke="#000000"
              strokeWidth={fan.outerStrokeWidth}
            />

            {/* Layer nodes - interactive circles at left edge intersections */}
            {geometry.layerBoundaries.map((layerData, index) => {
              const nodeY = layerData.bottom
              const nodeX = getLeftEdgeX(nodeY)
              const nodeId = `node-${layerData.layer.id}`
              const isHovered = hoveredNode === nodeId
              const isEditing = editingNode === layerData.layer.id
              const hasValue = layerData.layer.value !== undefined && layerData.layer.value !== null

              // A node marks the boundary below a layer. The bottom layer ends at the origin
              // and a zero-height layer at the top ends at the apex: neither is a breakpoint.
              if (index === geometry.layerBoundaries.length - 1) return null
              if (nodeY - geometry.endY < 0.5) return null

              return (
                <g key={nodeId}>
                  {/* Invisible larger hit area for easier hovering */}
                  <circle
                    cx={nodeX}
                    cy={nodeY}
                    r={12}
                    fill="transparent"
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredNode(nodeId)}
                    onMouseLeave={() => setHoveredNode(null)}
                    onClick={() => handleNodeClick(layerData.layer.id, layerData.layer.value)}
                  />
                  {/* Visible circle */}
                  <circle
                    cx={nodeX}
                    cy={nodeY}
                    r={isHovered ? 6 : 4}
                    fill={isHovered ? '#3b82f6' : '#ffffff'}
                    stroke={isHovered ? '#2563eb' : '#000000'}
                    strokeWidth={isHovered ? 2.5 : 1.5}
                    style={{
                      transition: 'all 0.2s ease',
                      pointerEvents: 'none'
                    }}
                  />
                  {/* Outer ring on hover */}
                  {isHovered && (
                    <circle
                      cx={nodeX}
                      cy={nodeY}
                      r={9}
                      fill="none"
                      stroke="#3b82f6"
                      strokeWidth={1.5}
                      opacity={0.5}
                      style={{
                        animation: 'pulse 1.5s ease-in-out infinite',
                        pointerEvents: 'none'
                      }}
                    />
                  )}

                  {/* Value display or input - only show if showBreakpoints is true */}
                  {showBreakpoints && hasValue && !isEditing && (() => {
                    const valueId = `value-${layerData.layer.id}`

                    // Use stored cumulative percentage if available (from calculation file mode)
                    // Otherwise calculate from bottom to current layer
                    let cumulativePercent = 0
                    let cumulativeAmount = layerData.layer.value || 0

                    if (layerData.layer.cumulativePercent !== undefined) {
                      // Use pre-calculated cumulative percentage from calculation file
                      cumulativePercent = layerData.layer.cumulativePercent
                      cumulativeAmount = layerData.layer.cumulativeAmount || layerData.layer.value || 0
                    } else {
                      // Calculate cumulative percentage from bottom to current layer (original logic)
                      // Note: We sum from bottom up to current layer (excluding layer 0 which is 100%)
                      const currentLayerIndex = index
                      const totalLayers = geometry.layerBoundaries.length

                      // Sum percentages from bottom (last layer) to current layer
                      // Start from the last layer and go up to current layer
                      for (let i = totalLayers - 1; i > currentLayerIndex; i--) {
                        const layer = config.layers[i]
                        cumulativePercent += layer.percent || 0
                      }
                      cumulativeAmount = layerData.layer.value || 0
                    }

                    // Format display: show "cumulativeAmount (cumulativePercent%)"
                    const formattedValue = config.breakpointDisplay === 'amount'
                      ? formatNumber(cumulativeAmount)
                      : `${formatNumber(cumulativeAmount)} (${cumulativePercent.toFixed(2)}%)`

                    // Calculate box dimensions based on text length
                    const textWidth = formattedValue.length * (fontSize * 0.5)
                    const boxWidth = textWidth + 16
                    const boxHeight = fontSize * 1.5

                    // By default the box sits just left of its node, clear of the chart.
                    // Near the origin there is no room on the left: keep it on the canvas
                    // and lift it above the node instead.
                    const defaultBoxX = Math.max(4, nodeX - 14 - boxWidth)
                    const overlapsNode = defaultBoxX + boxWidth > nodeX - 8
                    const defaultPos = {
                      x: defaultBoxX + 30,
                      y: overlapsNode ? nodeY - boxHeight - 6 : nodeY,
                    }
                    const valuePos = nodeValuePositions[valueId] || defaultPos
                    const boxX = valuePos.x - 30
                    const boxY = valuePos.y - boxHeight / 2

                    return (
                      <>
                        {/* Solid line connecting node to value box */}
                        <line
                          x1={nodeX}
                          y1={nodeY}
                          x2={boxX + boxWidth}
                          y2={valuePos.y}
                          stroke="#666666"
                          strokeWidth={1.5}
                          style={{ pointerEvents: 'none' }}
                        />

                        {/* Draggable value box */}
                        <g
                          style={{ cursor: 'move' }}
                          onMouseDown={(e) => {
                            const svg = e.currentTarget.ownerSVGElement
                            if (!svg) return

                            const pt = svg.createSVGPoint()
                            pt.x = e.clientX
                            pt.y = e.clientY
                            const svgP = pt.matrixTransform(svg.getScreenCTM()?.inverse())

                            setDraggedNodeValue(valueId)
                            setDragOffset({
                              x: svgP.x - valuePos.x,
                              y: svgP.y - valuePos.y
                            })
                          }}
                          onDoubleClick={() => {
                            handleNodeClick(
                              layerData.layer.id,
                              cumulativeAmount,
                              config.breakpointDisplay === 'amount' ? undefined : cumulativePercent
                            )
                          }}
                        >
                          {/* Box background and border */}
                          <rect
                            x={boxX}
                            y={boxY}
                            width={boxWidth}
                            height={boxHeight}
                            fill="#ffffff"
                            stroke="#333333"
                            strokeWidth={1.5}
                            rx={3}
                          />

                          {/* Value text */}
                          <text
                            x={boxX + boxWidth / 2}
                            y={valuePos.y}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            style={{
                              fontSize: fontSize * 0.85,
                              fontFamily: fontFamily,
                              fill: '#000000',
                              fontWeight: 500,
                              pointerEvents: 'none'
                            }}
                          >
                            {formattedValue}
                          </text>
                        </g>
                      </>
                    )
                  })()}

                  {isEditing && (
                    <foreignObject
                      x={Math.max(4, nodeX - 200)}
                      y={nodeY - 15}
                      width={250}
                      height={35}
                    >
                      <input
                        type="text"
                        value={editingValue}
                        onChange={(e) => {
                          // Allow numbers, commas, percentage sign, parentheses, spaces, and decimal points
                          const value = e.target.value.replace(/[^0-9,%.() ]/g, '')
                          setEditingValue(value)
                        }}
                        onBlur={() => handleValueUpdate(layerData.layer.id, editingValue)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            handleValueUpdate(layerData.layer.id, editingValue)
                          } else if (e.key === 'Escape') {
                            setEditingNode(null)
                            setEditingValue('')
                          }
                        }}
                        autoFocus
                        style={{
                          width: '100%',
                          height: '24px',
                          padding: '2px 6px',
                          fontSize: `${fontSize * 0.85}px`,
                          fontFamily: fontFamily,
                          border: '2px solid #3b82f6',
                          borderRadius: '4px',
                          outline: 'none',
                          backgroundColor: '#ffffff',
                          boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                        }}
                      />
                    </foreignObject>
                  )}
                </g>
              )
            })}
          </g>
        )}

        {renderLegend()}
        </g>
      </svg>
    )
  }
)
