import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { Button } from './Button.js'

interface DialogProps {
  open: boolean
  onDismiss: () => void
  title: string
  children: ReactNode
}

export function Dialog({ open, onDismiss, title, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const element = dialog.current
    if (!open || !element) return
    const returnFocus = document.activeElement
    element.showModal()

    return () => {
      element.close()
      if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus()
    }
  }, [open])

  return (
    <dialog
      className="fl-dialog"
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onDismiss()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
      <Button variant="secondary" onClick={onDismiss}>Cerrar</Button>
    </dialog>
  )
}
