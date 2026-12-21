import { useEffect, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { importLibraryCsv } from '../api/library'
import { useI18n } from '../i18n/useI18n'
import type { CsvImportSummary } from '../types/api'

const MAX_CSV_BYTES = 2_000_000

interface ImportCsvModalProps {
  token: string
  onClose: () => void
  onImported: (summary: CsvImportSummary) => Promise<void>
}

export function ImportCsvModal({
  token,
  onClose,
  onImported,
}: ImportCsvModalProps) {
  const { t } = useI18n()
  const [fileName, setFileName] = useState('')
  const [csvContent, setCsvContent] = useState('')
  const [importShelves, setImportShelves] = useState(true)
  const [importReviews, setImportReviews] = useState(true)
  const [importNotes, setImportNotes] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState<CsvImportSummary | null>(null)

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setError('')
    setSummary(null)
    const file = event.target.files?.[0]
    if (!file) {
      setFileName('')
      setCsvContent('')
      return
    }
    if (file.size > MAX_CSV_BYTES) {
      setFileName('')
      setCsvContent('')
      setError(t('import.fileTooLarge'))
      return
    }
    const text = await file.text()
    if (!text.trim()) {
      setFileName('')
      setCsvContent('')
      setError(t('import.fileEmpty'))
      return
    }
    setFileName(file.name)
    setCsvContent(text)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!csvContent.trim()) return
    setSubmitting(true)
    setError('')
    try {
      const result = await importLibraryCsv(
        {
          csv_content: csvContent,
          import_shelves: importShelves,
          import_reviews: importReviews,
          import_notes: importNotes,
        },
        token,
      )
      setSummary(result)
      await onImported(result)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('import.error'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="modal-backdrop-layer"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="detail-modal import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-csv-title"
      >
        <div className="detail-modal-header">
          <span className="section-kicker">{t('import.kicker')}</span>
          <button
            type="button"
            className="modal-close-button"
            onClick={onClose}
            aria-label={t('common.close')}
          >
            ×
          </button>
        </div>

        {error && (
          <div className="feedback modal-feedback feedback-error" role="status">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError('')}
              aria-label={t('common.closeMessage')}
            >
              ×
            </button>
          </div>
        )}

        <div className="detail-modal-body">
          <div>
            <h2 id="import-csv-title" className="confirm-modal-title">
              {t('import.title')}
            </h2>
            <p className="confirm-modal-text mt-2">{t('import.subtitle')}</p>
          </div>

          <p className="reread-empty-hint mb-0">{t('import.howTo')}</p>

          <form className="detail-panel" onSubmit={handleSubmit}>
            <label className="detail-field">
              <span>{t('import.fileLabel')}</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="import-file-input"
                onChange={(event) => void handleFileChange(event)}
              />
            </label>
            {fileName && <span className="home-block-meta">{fileName}</span>}

            <div className="import-options">
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={importShelves}
                  onChange={(event) => setImportShelves(event.target.checked)}
                />
                <span>{t('import.optShelves')}</span>
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={importReviews}
                  onChange={(event) => setImportReviews(event.target.checked)}
                />
                <span>{t('import.optReviews')}</span>
              </label>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={importNotes}
                  onChange={(event) => setImportNotes(event.target.checked)}
                />
                <span>{t('import.optNotes')}</span>
              </label>
            </div>

            <div className="panel-actions">
              <button type="button" className="text-button" onClick={onClose}>
                {t('common.close')}
              </button>
              <button
                type="submit"
                className="primary-button panel-submit"
                disabled={submitting || !csvContent}
              >
                {submitting ? t('import.importing') : t('import.submit')}
              </button>
            </div>
          </form>

          {summary && (
            <section className="detail-panel import-summary-panel" aria-live="polite">
              <h3>{t('import.doneTitle')}</h3>
              <div className="stats-grid">
                <div className="stat-card">
                  <strong>{summary.imported}</strong>
                  <span>{t('import.statImported')}</span>
                </div>
                <div className="stat-card">
                  <strong>{summary.skipped_duplicates}</strong>
                  <span>{t('import.statDuplicates')}</span>
                </div>
                <div className="stat-card">
                  <strong>{summary.shelves_created}</strong>
                  <span>{t('import.statShelves')}</span>
                </div>
                <div className="stat-card">
                  <strong>{summary.reviews_imported}</strong>
                  <span>{t('import.statReviews')}</span>
                </div>
                <div className="stat-card">
                  <strong>{summary.notes_imported}</strong>
                  <span>{t('import.statNotes')}</span>
                </div>
              </div>

              {summary.imported > 0 && (
                <p className="panel-hint">{t('import.enrichTip')}</p>
              )}

              {summary.errors.length > 0 && (
                <div className="import-warnings">
                  <strong>
                    {t('import.warningsTitle', { count: summary.skipped_invalid })}
                  </strong>
                  <ul>
                    {summary.errors.map((item) => (
                      <li key={`${item.row}-${item.reason}`}>
                        #{item.row}
                        {item.title ? ` (${item.title})` : ''}: {item.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
