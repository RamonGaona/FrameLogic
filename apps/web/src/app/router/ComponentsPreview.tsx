import { useState } from 'react'
import { Button } from '../../design-system/components/Button.js'
import { Dialog } from '../../design-system/components/Dialog.js'
import { Alert, EmptyState, LoadingState } from '../../design-system/components/Feedback.js'
import { TextArea, TextField } from '../../design-system/components/Fields.js'

export default function ComponentsPreview() {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [checked, setChecked] = useState(false)
  const nameError = checked && !name.trim() ? 'Escribe un nombre de muestra.' : undefined

  return (
    <div className="fl-stack">
      <h1>Primitivas de interfaz</h1>
      <form className="fl-panel fl-stack" noValidate onSubmit={(event) => {
        event.preventDefault()
        setChecked(true)
      }}>
        <TextField label="Nombre de muestra" name="sampleName" value={name} required
          hint="Utiliza un valor ficticio." error={nameError}
          onChange={(event) => setName(event.currentTarget.value)} />
        <TextArea label="Observaciones" name="sampleNotes" rows={3} hint="Campo opcional." />
        <div className="fl-actions">
          <Button type="submit">Validar campos</Button>
          <Button variant="secondary" onClick={() => setOpen(true)}>Abrir diálogo</Button>
          <Button variant="quiet" disabled>Acción deshabilitada</Button>
          <Button loading>Procesando</Button>
        </div>
      </form>
      <Alert title="Información">La validación se realiza en el navegador.</Alert>
      <LoadingState label="Cargando datos de muestra…" />
      <EmptyState title="Sin resultados" description="Aún no hay registros de muestra." />
      <Dialog open={open} onDismiss={() => setOpen(false)} title="Diálogo de muestra">
        <p>Puedes cerrarlo con Escape o con el botón Cerrar.</p>
      </Dialog>
    </div>
  )
}
