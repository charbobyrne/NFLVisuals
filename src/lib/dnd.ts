import { useState, type DragEvent } from 'react'
import { setActiveTeam } from './spots'

const TYPE = 'application/x-nfl-team'

/** Touch screens (iPhone, iPad): no mouse to drag with, and a draggable element
 *  turns a long press into a drag preview instead of a normal tap or scroll. */
const TOUCH = typeof window !== 'undefined' && window.matchMedia('(hover: none) and (pointer: coarse)').matches

/** Props that make an element draggable as a team (none on touch screens). */
export function teamDragProps(teamId: string) {
  if (TOUCH) return {}
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(TYPE, teamId)
      e.dataTransfer.setData('text/plain', teamId)
      e.dataTransfer.effectAllowed = 'move'
      // Light up the seed slots this team could take (after the drag image is taken).
      setTimeout(() => setActiveTeam(teamId))
    },
    onDragEnd: () => setActiveTeam(null),
  }
}

/** Drop-target props + hover state; calls onDrop with the dragged team id. */
export function useTeamDrop(onDrop: ((teamId: string) => void) | undefined) {
  const [over, setOver] = useState(false)
  if (!onDrop) return { over: false, dropProps: {} }
  return {
    over,
    dropProps: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TYPE)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        if (!over) setOver(true)
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        setOver(false)
        const id = e.dataTransfer.getData(TYPE)
        if (id) onDrop(id)
      },
    },
  }
}
