import { useState, type DragEvent } from 'react'

const TYPE = 'application/x-nfl-team'

/** Props that make an element draggable as a team. */
export function teamDragProps(teamId: string) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(TYPE, teamId)
      e.dataTransfer.setData('text/plain', teamId)
      e.dataTransfer.effectAllowed = 'move'
    },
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
