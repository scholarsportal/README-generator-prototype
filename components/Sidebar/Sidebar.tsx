'use client'

import { useState } from 'react'
import type { DatasetMeta, DataFile, Section, GenerationMode, CustomSection } from '@/lib/types'
import { SECTION_META, PINK_SECTIONS, GREEN_SECTIONS } from '@/lib/types'
import { formatBytes, fileExt, buildTree, isTabular } from '@/lib/template'
import type { SectionBlock } from '@/lib/sections'
import { formatHint } from '@/lib/plaintext'
import type { TableEdit } from '@/lib/tables'
import { EMPTY_EDIT } from '@/lib/tables'
import SectionTable from './SectionTable'
import type { TreeNode } from '@/lib/types'
import styles from './Sidebar.module.css'

/** Past this many files in a dataset, folders in the tree start collapsed. */
const COLLAPSE_THRESHOLD = 30

/**
 * What each section's info tooltip says, keyed by the label it sits beside.
 * Rewording one is a single line here; nothing else needs touching.
 */
/** Roughly how tall a tooltip gets, for deciding which way it should open. */
const TOOLTIP_ROOM = 140

const SECTION_INFO: Record<string, string> = {
  'Files to include':
    'This applies to the File List and Variable List / Data Dictionary sections. ' +
    'Select C1 if you want the file listed in the file listing, and C2 if you want ' +
    'the data file included in the variable list / data dictionary. Restricted files ' +
    'are unselected by default but can be selected, use your own discretion.',
  'Generation mode':
    'Selecting Advanced lets you configure the specific sections you want. ' +
    'Select Minimum if you want the standard sections.',
  'Custom sections':
    'Lets you add sections to the README that are not listed above. Fill in your own ' +
    'title and content.',
}

interface SidebarProps {
  token: string
  onTokenChange: (t: string) => void
  hasSignedUrls: boolean
  fetching: boolean
  meta: DatasetMeta | null
  files: DataFile[]
  selectedIds: Set<number>
  variableIds: Set<number>
  onToggleFile: (id: number, checked: boolean) => void
  onToggleVariable: (id: number, checked: boolean) => void
  onToggleAll: (checked: boolean) => void
  sections: Section[]
  onToggleSection: (s: Section) => void
  mode: GenerationMode
  onModeChange: (m: GenerationMode) => void
  customSections: CustomSection[]
  onAddCustomSection: (section: CustomSection) => void
  onRemoveCustomSection: (id: string) => void
  onUpdateCustomSection: (id: string, field: 'title' | 'content', value: string) => void
  hasReadme: boolean
  version: string
  versions: { label: string; value: string }[]
  onVersionChange: (v: string) => void
  onGenerate: () => void
  generating: boolean
  /** Drops everything authored and regenerates from the dataset's own content. */
  onResetEdits: () => void
  /** True when the README on screen was generated with edits in place. */
  editsInReadme: boolean
  error: string
  /** Each section's content as it will appear, keyed by section. */
  sectionBlocks: Partial<Record<Section, SectionBlock>>
  /** Text the user has typed, keyed by section. Absent = using the dataset's own content. */
  sectionText: Partial<Record<Section, string>>
  onSectionTextChange: (s: Section, value: string) => void
  onSectionReset: (s: Section) => void
  /** Columns added and cells typed in the Files and Variables grids. */
  tableEdits: { files?: TableEdit; variables?: TableEdit }
  onTableEditChange: (which: 'files' | 'variables', edit: TableEdit) => void
  /** Called when the Variables editor opens, so its data can be fetched. */
  onNeedVariables?: () => void
  /** True before anything is generated: the panel is centred and roomier. */
  wide: boolean
}

export default function Sidebar({
  fetching,
  meta, files, selectedIds, variableIds, onToggleFile, onToggleVariable, onToggleAll,
  sections, onToggleSection,
  mode, onModeChange,
  customSections, onAddCustomSection, onRemoveCustomSection, onUpdateCustomSection,
  hasReadme, version, versions, onVersionChange,
  onGenerate, generating, onResetEdits, editsInReadme,
  error,
  sectionBlocks, sectionText, onSectionTextChange, onSectionReset, wide,
  tableEdits, onTableEditChange, onNeedVariables,
}: SidebarProps) {
  const tree = files.length ? buildTree(files) : null

  // Search over the tree. It changes what is shown and nothing else: ticks are
  // never touched, so a search cannot quietly drop a file from the README.
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  // A few hundred expanded rows is not something anyone can read, so a large
  // dataset starts collapsed.
  const collapseByDefault = files.length >= COLLAPSE_THRESHOLD
  const anyMatch = !q || !tree || subtreeMatches(tree, q)
  const canGenerate = !!meta && selectedIds.size > 0 && !generating

  const allMinChecked = PINK_SECTIONS.every((s) => sections.includes(s))
  const allEnhChecked = GREEN_SECTIONS.every((s) => sections.includes(s))

  const tabularFiles = files.filter(isTabular)
  const allFilesChecked = files.length > 0 && files.every((f) => selectedIds.has(f.id))
  const allVarsChecked = tabularFiles.length > 0 && tabularFiles.every((f) => variableIds.has(f.id))
  const hasRestricted = files.some((f) => f.restricted)

  // counts
  const fileCount = selectedIds.size
  const fileTotal = files.length
  const varCount = variableIds.size
  const varTotal = tabularFiles.length

  // Which section editors are open. Several can be open at once.
  const [expanded, setExpanded] = useState<Set<Section>>(new Set())
  function toggleExpanded(s: Section) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(s)) {
        next.delete(s)
      } else {
        next.add(s)
        // Variable metadata is a separate request, so it is only fetched when
        // someone actually opens that editor.
        if (s === 'variables') onNeedVariables?.()
      }
      return next
    })
  }

  // Open or close a whole group of sections at once. Expanding a group that
  // contains Variables triggers the same fetch as opening it on its own.
  function setExpandedFor(list: Section[], open: boolean) {
    setExpanded((prev) => {
      const next = new Set(prev)
      for (const s of list) {
        if (open) next.add(s)
        else next.delete(s)
      }
      return next
    })
    if (open && list.includes('variables')) onNeedVariables?.()
  }

  function expandControls(list: Section[]) {
    const anyOpen = list.some((s) => expanded.has(s))
    const allOpen = list.every((s) => expanded.has(s))
    return (
      <span className={styles.expandControls}>
        <button
          type="button"
          className={styles.expandAllBtn}
          onClick={() => setExpandedFor(list, true)}
          disabled={allOpen}
        >
          Expand all
        </button>
        <button
          type="button"
          className={styles.expandAllBtn}
          onClick={() => setExpandedFor(list, false)}
          disabled={!anyOpen}
        >
          Collapse all
        </button>
      </span>
    )
  }

  function tableHandlers(which: 'files' | 'variables') {
    const current = tableEdits[which] ?? EMPTY_EDIT
    return {
      edit: current,
      onCellChange: (rowKey: string, column: string, value: string) => {
        onTableEditChange(which, {
          ...current,
          cells: { ...current.cells, [rowKey]: { ...(current.cells[rowKey] || {}), [column]: value } },
        })
      },
      onAddColumn: (name: string) => {
        onTableEditChange(which, { ...current, extraColumns: [...current.extraColumns, name] })
      },
      onRemoveColumn: (name: string) => {
        const cells: TableEdit['cells'] = {}
        for (const [rowKey, row] of Object.entries(current.cells)) {
          const { [name]: _removed, ...rest } = row
          if (Object.keys(rest).length) cells[rowKey] = rest
        }
        onTableEditChange(which, { extraColumns: current.extraColumns.filter((c) => c !== name), cells })
      },
      onRenameColumn: (from: string, to: string) => {
        const cells: TableEdit['cells'] = {}
        for (const [rowKey, row] of Object.entries(current.cells)) {
          const next = { ...row }
          if (from in next) { next[to] = next[from]; delete next[from] }
          cells[rowKey] = next
        }
        onTableEditChange(which, {
          extraColumns: current.extraColumns.map((c) => (c === from ? to : c)),
          cells,
        })
      },
    }
  }

  function toggleAllVars(checked: boolean) {
    tabularFiles.forEach((f) => onToggleVariable(f.id, checked))
  }

  function toggleAllMin(checked: boolean) {
    PINK_SECTIONS.forEach((s) => {
      const has = sections.includes(s)
      if (checked && !has) onToggleSection(s)
      if (!checked && has) onToggleSection(s)
    })
  }

  function toggleAllEnh(checked: boolean) {
    GREEN_SECTIONS.forEach((s) => {
      const has = sections.includes(s)
      if (checked && !has) onToggleSection(s)
      if (!checked && has) onToggleSection(s)
    })
  }

  const [pendingVersion, setPendingVersion] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)

  function handleVersionChange(v: string) {
    if (hasReadme) {
      setPendingVersion(v)
    } else {
      onVersionChange(v)
    }
  }

  function renderSectionRow(s: Section, opts: { checkbox: boolean; dotColor?: string }) {
    return (
      <SectionRow
        key={s}
        section={s}
        label={SECTION_META[s].label}
        description={SECTION_META[s].description}
        checkbox={opts.checkbox}
        dotColor={opts.dotColor}
        checked={sections.includes(s)}
        onToggle={() => onToggleSection(s)}
        block={sectionBlocks[s]}
        tableProps={
          s === 'files' || s === 'variables'
            ? { ...tableHandlers(s), readOnly: s === 'variables' }
            : undefined
        }
        text={sectionText[s]}
        onTextChange={(v) => onSectionTextChange(s, v)}
        onReset={() => onSectionReset(s)}
        open={expanded.has(s)}
        onToggleOpen={() => toggleExpanded(s)}
      />
    )
  }

  return (
    <aside className={`${styles.sidebar} ${wide ? styles.sidebarWide : ''}`}>
      {/* Version change confirmation modal */}
      {pendingVersion && (
        <div className={styles.versionModalOverlay} onClick={() => setPendingVersion(null)}>
          <div className={styles.versionModal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.versionModalTitle}>Change version?</div>
            <p className={styles.versionModalBody}>
              Your current README will be cleared, so save or download it first if you need it.
              Anything you typed into a section is kept, and will still be used for the new version.
            </p>
            <div className={styles.versionModalActions}>
              <button className={styles.btn} onClick={() => setPendingVersion(null)}>Cancel</button>
              <button
                className={`${styles.btn} ${styles.btnAccent}`}
                onClick={() => { onVersionChange(pendingVersion); setPendingVersion(null); }}
              >
                Proceed
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Reset edits confirmation modal — same shape as the version one */}
      {confirmReset && (
        <div className={styles.versionModalOverlay} onClick={() => setConfirmReset(false)}>
          <div className={styles.versionModal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.versionModalTitle}>Reset all edits?</div>
            <p className={styles.versionModalBody}>
              Everything you typed is removed — section text, the columns and cells added to
              the Files and Variables tables, and your custom sections — and the README is
              generated again from the dataset&rsquo;s own content. Your file and section
              choices are kept. This cannot be undone, so download the README you have now
              if you want to keep it.
            </p>
            <div className={styles.versionModalActions}>
              <button className={styles.btn} onClick={() => setConfirmReset(false)}>Cancel</button>
              <button
                className={`${styles.btn} ${styles.btnAccent}`}
                onClick={() => { onResetEdits(); setConfirmReset(false); }}
              >
                Reset and regenerate
              </button>
            </div>
          </div>
        </div>
      )}
      <div className={`${styles.scroll} ${wide ? styles.scrollWide : ''}`} data-sidebar-scroll>

        {fetching && (
          <div className={styles.fetchingState}>
            <div className={styles.spinner} />
            <span>Loading dataset…</span>
          </div>
        )}

        {error && <div className={styles.error}>{error}</div>}

        {meta && (
          <div>
            <label className={styles.label}>Dataset</label>
            <div className={styles.metaCard}>
              {([['title', meta.title], ['authors', meta.authors], ['DOI', meta.doi], ['version', meta.version], ['license', meta.license]] as [string, string][])
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className={styles.metaRow}>
                    <span className={styles.metaKey}>{k}</span>
                    <span className={styles.metaVal}>{v}</span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Version selector */}
        {meta && versions.length > 0 && (
          <div>
            <label className={styles.label} htmlFor="version-select">Dataset Version</label>
            <select
              id="version-select"
              className={styles.versionSelect}
              value={version}
              onChange={(e) => handleVersionChange(e.target.value)}
            >
              {versions.map((v) => (
                <option key={v.value} value={v.value}>{v.label}</option>
              ))}
            </select>
          </div>
        )}

        {/* Version banner when non-latest selected */}
        {versions.length > 0 && version !== versions[0]?.value && (
          <div className={styles.versionBanner}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0 }}>
              <circle cx="6" cy="6" r="5" stroke="currentColor" strokeWidth="1.2"/>
              <path d="M6 4V6.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
              <circle cx="6" cy="8.5" r="0.6" fill="currentColor"/>
            </svg>
            Not the most recent version — viewing {versions.find((v) => v.value === version)?.label || version}
          </div>
        )}

        {tree && (
          <div>
            <div className={styles.labelRow}>
              <label className={styles.label}>Files to include</label>
              <SectionInfo label="Files to include" />
            </div>

            {/* Legend box */}
            <div className={styles.fileListLegend}>
              <span className={styles.legendLine}>
                <span className={styles.legendNum}>C1</span>
                file list — include file in README
                <span className={styles.legendCount}>{fileCount} / {fileTotal}</span>
              </span>
              <span className={styles.legendLine}>
                <span className={styles.legendNum}>C2</span>
                var list — include variable metadata
                <span className={styles.legendCount}>{varCount} / {varTotal}</span>
              </span>
              {hasRestricted && (
                <span className={styles.legendRestricted}>
                  <svg width="11" height="11" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0 }}>
                    <rect x="2" y="5" width="8" height="6" rx="1.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.2"/>
                    <path d="M4 5V3.5a2 2 0 0 1 4 0" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
                  </svg>
                  restricted files are unchecked by default
                </span>
              )}
            </div>

            <div className={styles.fileSearchRow}>
              <input
                type="text"
                className={styles.fileSearch}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search files and folders"
                aria-label="Search files and folders"
                autoComplete="off"
                spellCheck={false}
              />
              {query && (
                <button
                  type="button"
                  className={styles.fileSearchClear}
                  onClick={() => setQuery('')}
                  aria-label="Clear the file search"
                  title="Clear"
                >
                  &times;
                </button>
              )}
            </div>

            <div className={styles.fileTreeWrap}>
              {/* Keyed so switching version does not leave folders remembering
                  an open state that belonged to a different dataset. */}
              <div className={styles.fileTree} key={`${version}:${files.length}`}>
                {/* Select-all row */}
                <div className={`${styles.fileRow} ${styles.fileRowSelectAll}`}>
                  <div className={styles.cbColHeader}>
                    <span className={styles.cbBadge}>C1</span>
                    <input
                      type="checkbox"
                      checked={allFilesChecked}
                      onChange={(e) => onToggleAll(e.target.checked)}
                      title="Select all files"
                      aria-label="Include every file in the file list"
                    />
                  </div>
                  <div className={styles.cbColHeader}>
                    <span className={styles.cbBadge}>C2</span>
                    <input
                      type="checkbox"
                      checked={allVarsChecked}
                      onChange={(e) => toggleAllVars(e.target.checked)}
                      title="Select all variables"
                      aria-label="Include variable metadata for every tabular file"
                    />
                  </div>
                  <span className={styles.fileNameCol} />
                  <span className={styles.fileSizeCol} />
                  <span className={styles.lockCol} />
                </div>

                <TreeLevel
                  node={tree}
                  files={files}
                  selectedIds={selectedIds}
                  variableIds={variableIds}
                  onToggleFile={onToggleFile}
                  onToggleVariable={onToggleVariable}
                  depth={0}
                  pathPrefix=""
                  query={q}
                  defaultOpen={!collapseByDefault}
                  showAll={false}
                />

                {!anyMatch && (
                  <div className={styles.fileSearchEmpty}>
                    Nothing matches &ldquo;{query.trim()}&rdquo;.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {meta && <hr className={styles.divider} />}

        {meta && (
          <div>
            <div className={styles.labelRow}>
              <label className={styles.label}>Generation mode</label>
              <SectionInfo label="Generation mode" />
            </div>
            <div className={styles.modeToggle}>
              <button
                className={`${styles.modeBtn} ${mode === 'basic' ? styles.modeBtnActive : ''}`}
                onClick={() => onModeChange('basic')}
              >
                <span className={styles.modeBtnTitle}>Minimum</span>
                <span className={styles.modeBtnSub}>Core README fields</span>
              </button>
              <button
                className={`${styles.modeBtn} ${mode === 'advanced' ? styles.modeBtnActive : ''}`}
                onClick={() => onModeChange('advanced')}
              >
                <span className={styles.modeBtnTitle}>Advanced</span>
                <span className={styles.modeBtnSub}>Choose your sections</span>
              </button>
            </div>
          </div>
        )}

        {meta && (
          <div className={styles.sectionHint}>
            Open a section to see and edit what goes into it.
          </div>
        )}

        {mode === 'advanced' && meta && (
          <div>
            <div className={styles.tierBlock}>
              <div className={styles.tierLabelRow}>
                <div className={styles.tierLabel}>
                  <span className={styles.tierDot} style={{ background: '#ea9999' }} />
                  Minimum
                </div>
                <span className={styles.rowActions}>
                  {expandControls(PINK_SECTIONS)}
                  <label className={styles.selectAllCheck}>
                    <input
                      type="checkbox"
                      checked={allMinChecked}
                      onChange={(e) => toggleAllMin(e.target.checked)}
                      aria-label="Include every Minimum section"
                    />
                    all
                  </label>
                </span>
              </div>
              {PINK_SECTIONS.map((s) => renderSectionRow(s, { checkbox: true }))}
            </div>
            <div className={styles.tierBlock}>
              <div className={styles.tierLabelRow}>
                <div className={styles.tierLabel}>
                  <span className={styles.tierDot} style={{ background: '#93c47d' }} />
                  Enhanced
                </div>
                <span className={styles.rowActions}>
                  {expandControls(GREEN_SECTIONS)}
                  <label className={styles.selectAllCheck}>
                    <input
                      type="checkbox"
                      checked={allEnhChecked}
                      onChange={(e) => toggleAllEnh(e.target.checked)}
                      aria-label="Include every Enhanced section"
                    />
                    all
                  </label>
                </span>
              </div>
              {GREEN_SECTIONS.map((s) => renderSectionRow(s, { checkbox: true }))}
            </div>
          </div>
        )}

        {mode === 'advanced' && (
          <div>
            <div className={styles.tierLabel} style={{ marginBottom: 8 }}>
              <span className={styles.tierDot} style={{ background: 'var(--border-mid)' }} />
              Custom sections
              <SectionInfo label="Custom sections" />
            </div>
            {customSections.map((cs) => (
              <div key={cs.id} className={styles.customCard}>
                <div className={styles.customCardHeader}>
                  <input
                    type="text"
                    className={styles.customTitleInput}
                    value={cs.title}
                    onChange={(e) => onUpdateCustomSection(cs.id, 'title', e.target.value)}
                    placeholder="Section title"
                    aria-label="Custom section title"
                  />
                  <button
                    className={styles.removeBtn}
                    onClick={() => onRemoveCustomSection(cs.id)}
                    title="Remove"
                    aria-label={`Remove custom section${cs.title ? `: ${cs.title}` : ''}`}
                  >
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                    </svg>
                  </button>
                </div>
                <textarea
                  className={styles.customContentInput}
                  value={cs.content}
                  onChange={(e) => onUpdateCustomSection(cs.id, 'content', e.target.value)}
                  placeholder="Section content…"
                  aria-label={`Content of custom section${cs.title ? `: ${cs.title}` : ''}`}
                  rows={3}
                />
              </div>
            ))}
            <button
              className={`${styles.btn} ${styles.btnFull}`}
              onClick={() => onAddCustomSection({ id: crypto.randomUUID(), title: '', content: '' })}
            >
              + Add custom section
            </button>
          </div>
        )}

        {mode === 'basic' && meta && (
          <div className={styles.basicSummary}>
            <div className={styles.basicSummaryHead}>
              <span className={styles.basicSummaryTitle}>Will include:</span>
              {expandControls(PINK_SECTIONS)}
            </div>
            {PINK_SECTIONS.map((s) => renderSectionRow(s, { checkbox: false, dotColor: '#ea9999' }))}
          </div>
        )}

        {meta && (
          <div className={styles.generateRow}>
            <button
              className={`${styles.btn} ${styles.btnAccent} ${styles.btnGenerate}`}
              onClick={onGenerate}
              disabled={!canGenerate}
            >
              {generating ? 'Generating…' : 'Generate README'}
            </button>
            {editsInReadme && (
              <button
                type="button"
                className={`${styles.btn} ${styles.resetEditsBtn}`}
                onClick={() => setConfirmReset(true)}
                disabled={generating}
                title="Remove your edits and generate again from the dataset's own content"
              >
                Reset edits
              </button>
            )}
          </div>
        )}

      </div>
    </aside>
  )
}

// ── One section: checkbox, expander, and its editable content ────────────────

interface TableProps {
  edit: TableEdit
  onCellChange: (rowKey: string, column: string, value: string) => void
  onAddColumn: (name: string) => void
  onRemoveColumn: (name: string) => void
  onRenameColumn: (from: string, to: string) => void
  /** True for the Variables tables: display only, no editing affordances. */
  readOnly?: boolean
}

function SectionRow({
  section, label, description, checkbox, dotColor, checked, onToggle,
  block, text, onTextChange, onReset, open, onToggleOpen, tableProps,
}: {
  section: Section
  label: string
  description: string
  checkbox: boolean
  dotColor?: string
  checked: boolean
  onToggle: () => void
  block?: SectionBlock
  text?: string
  onTextChange: (v: string) => void
  onReset: () => void
  open: boolean
  onToggleOpen: () => void
  /** Supplied for the two table sections only. */
  tableProps?: TableProps
}) {
  const edited = text !== undefined
  const editable = block ? block.editable : true
  // The box holds plain text, not markdown: it is converted back at generation
  // according to the section's shape. Sections with no dataset metadata start
  // empty with the guidance as a grey placeholder.
  const defaultValue = block ? (block.placeholder ? '' : block.plain) : ''
  const value = text !== undefined ? text : defaultValue
  const hint = block ? formatHint(block.kind) : ''

  return (
    <div className={styles.sectionItem}>
      <div className={styles.sectionRow}>
        {checkbox ? (
          <label className={styles.toggleItem}>
            <input type="checkbox" checked={checked} onChange={onToggle} />
            {label}
          </label>
        ) : (
          <span className={styles.toggleItem}>
            <span className={styles.basicDot} style={dotColor ? { background: dotColor } : undefined} />
            {label}
          </span>
        )}
        {edited && <span className={styles.editedTag}>edited</span>}
        <button
          type="button"
          className={styles.expandBtn}
          onClick={onToggleOpen}
          aria-expanded={open}
          aria-label={open ? `Hide ${label} content` : `Edit ${label} content`}
          title={description}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none"
            style={{ transform: open ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform .15s' }}>
            <path d="M3 2L7 5L3 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {open && (
        <div className={styles.sectionEditor}>
          {!block && (
            <div className={styles.sectionNote}>Load a dataset to see this section.</div>
          )}

          {block && !editable && block.tables && tableProps && (
            <SectionTable
              models={block.tables}
              emptyNote={
                section === 'variables'
                  ? 'No variable metadata yet. Tick tabular files in column C2 above.'
                  : 'No files selected yet.'
              }
              {...tableProps}
            />
          )}

          {block && editable && (
            <>
              <textarea
                className={styles.sectionTextarea}
                value={value}
                placeholder={block.placeholder}
                onChange={(e) => onTextChange(e.target.value)}
                aria-label={`${label} content`}
                rows={Math.min(12, Math.max(3, value.split('\n').length + 1))}
              />
              <div className={styles.sectionEditorFoot}>
                <span>{hint}</span>
                {edited && (
                  <button type="button" className={styles.resetBtn} onClick={onReset}>Reset</button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ── File tree ─────────────────────────────────────────────────────────────────

/** Whether a file's own name matches the search. */
function fileMatches(file: DataFile, q: string): boolean {
  return file.name.toLowerCase().includes(q)
}

/**
 * Whether anything in this subtree matches — a file name, or a folder name at
 * any depth. A folder's own name counts, so typing a folder name finds it.
 */
function subtreeMatches(node: TreeNode, q: string): boolean {
  if (node.files.some((f) => fileMatches(f, q))) return true
  return Object.entries(node.dirs).some(
    ([name, child]) => name.toLowerCase().includes(q) || subtreeMatches(child, q)
  )
}

function TreeLevel({ node, files, selectedIds, variableIds, onToggleFile, onToggleVariable, depth, pathPrefix, query, defaultOpen, showAll }: {
  node: TreeNode; files: DataFile[]; selectedIds: Set<number>; variableIds: Set<number>
  onToggleFile: (id: number, checked: boolean) => void
  onToggleVariable: (id: number, checked: boolean) => void
  depth: number
  pathPrefix: string
  /** Lowercased search text, empty when not searching. */
  query: string
  /** Whether folders at this level start open. */
  defaultOpen: boolean
  /** True when an ancestor folder's name matched, so everything below shows. */
  showAll: boolean
}) {
  return (
    <>
      {/* folders first, the way every file browser orders them */}
      {Object.entries(node.dirs).map(([dirName, child]) => {
        const nameHit = !!query && dirName.toLowerCase().includes(query)
        // While searching, a folder with no match in it and none in its own
        // name is not rendered at all.
        if (query && !showAll && !nameHit && !subtreeMatches(child, query)) return null
        return (
          <FolderNode
            key={dirName}
            name={dirName}
            fullPath={pathPrefix ? `${pathPrefix}/${dirName}` : dirName}
            node={child}
            files={files}
            selectedIds={selectedIds}
            variableIds={variableIds}
            onToggleFile={onToggleFile}
            onToggleVariable={onToggleVariable}
            depth={depth}
            pathPrefix={pathPrefix ? `${pathPrefix}/${dirName}` : dirName}
            query={query}
            defaultOpen={defaultOpen}
            showAll={showAll || nameHit}
          />
        )
      })}
      {node.files.map((f) => {
        if (query && !showAll && !fileMatches(f, query)) return null
        return (
          <FileItem
            key={f.id}
            file={f}
            depth={depth}
            checked={selectedIds.has(f.id)}
            varChecked={variableIds.has(f.id)}
            onToggleFile={onToggleFile}
            onToggleVariable={onToggleVariable}
          />
        )
      })}
    </>
  )
}

function FileItem({ file, depth, checked, varChecked, onToggleFile, onToggleVariable }: {
  file: DataFile; depth: number; checked: boolean; varChecked: boolean
  onToggleFile: (id: number, checked: boolean) => void
  onToggleVariable: (id: number, checked: boolean) => void
}) {
  const tabular = isTabular(file)
  const [showTip, setShowTip] = useState(false)

  return (
    <div className={`${styles.fileRow} ${file.restricted ? styles.fileRowRestricted : ''}`}>
      <div className={styles.cbCol}>
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onToggleFile(file.id, e.target.checked)}
          aria-label={`Include ${file.name} in the file list`}
        />
      </div>
      <div className={styles.cbCol}>
        {tabular
          ? <input
              type="checkbox"
              checked={varChecked}
              onChange={(e) => onToggleVariable(file.id, e.target.checked)}
              aria-label={`Include variable metadata for ${file.name}`}
            />
          : <span className={styles.cbPlaceholder} />
        }
      </div>
      {/* one rail per level: a child always traces back to its parent */}
      {Array.from({ length: depth }, (_, i) => (
        <span key={i} className={styles.rail} />
      ))}
      {/* stands in for a folder's chevron, so file and folder names align */}
      <span className={styles.chevSpacer} />
      <span className={styles.extBadge}>{fileExt(file.name)}</span>
      <span
        className={`${styles.fileName} ${file.restricted ? styles.fileNameRestricted : ''}`}
        title={file.restricted ? `${file.name} — restricted` : file.name}
      >
        {file.name}
      </span>
      <span className={styles.fileSize}>{formatBytes(file.size)}</span>
      <span className={styles.lockCol}>
        {file.restricted && (
          <span
            className={styles.unlockIcon}
            onMouseEnter={() => setShowTip(true)}
            onMouseLeave={() => setShowTip(false)}
          >
            <UnlockIcon />
            {showTip && <span className={styles.restrictedTip}>Restricted file</span>}
          </span>
        )}
      </span>
    </div>
  )
}

function UnlockIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
      <rect x="2" y="5" width="8" height="6" rx="1.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.2"/>
      <path d="M4 5V3.5a2 2 0 0 1 4 0" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
    </svg>
  )
}

// ── Section info tooltip ──────────────────────────────────────────────────────
// The same control as the one beside the app name in the header, down to the
// icon: the round outline is the SVG's own circle rather than a CSS border.

function SectionInfo({ label }: { label: string }) {
  const [visible, setVisible] = useState(false)
  const [above, setAbove] = useState(false)
  const text = SECTION_INFO[label] || ''
  if (!text) return null

  // The panel scrolls, and overflow clips an absolutely positioned tooltip, so
  // a trigger low in the panel opens upwards. Measured once, on the way in.
  function place(e: React.MouseEvent | React.FocusEvent) {
    const btn = e.currentTarget as HTMLElement
    const panel = btn.closest('[data-sidebar-scroll]')
    if (panel) {
      const b = btn.getBoundingClientRect()
      const p = panel.getBoundingClientRect()
      setAbove(b.bottom + TOOLTIP_ROOM > p.bottom)
    }
    setVisible(true)
  }

  return (
    <span className={styles.infoWrap}>
      <button
        type="button"
        className={styles.infoBtn}
        onMouseEnter={place}
        onMouseLeave={() => setVisible(false)}
        onFocus={place}
        onBlur={() => setVisible(false)}
        aria-label={`About ${label}`}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.2"/>
          <path d="M7 6.5V10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
          <circle cx="7" cy="4.5" r="0.7" fill="currentColor"/>
        </svg>
      </button>
      {visible && (
        <span
          className={`${styles.infoTip} ${above ? styles.infoTipAbove : ''}`}
          role="tooltip"
        >
          {text}
        </span>
      )}
    </span>
  )
}

function FolderNode({ name, fullPath, node, files, selectedIds, variableIds, onToggleFile, onToggleVariable, depth, pathPrefix, query, defaultOpen, showAll }: {
  name: string; fullPath: string; node: TreeNode; files: DataFile[]
  selectedIds: Set<number>; variableIds: Set<number>
  onToggleFile: (id: number, checked: boolean) => void
  onToggleVariable: (id: number, checked: boolean) => void
  depth: number
  pathPrefix: string
  query: string
  defaultOpen: boolean
  showAll: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  // Any folder still rendered during a search either holds a match or matched
  // by name, so it opens itself — otherwise the match would sit inside a shut
  // folder and look like no result at all. What was opened by hand is kept in
  // `open` and comes back when the box is cleared.
  const openNow = query ? true : open

  function collectFileIds(n: TreeNode): number[] {
    return [...n.files.map((f) => f.id), ...Object.values(n.dirs).flatMap(collectFileIds)]
  }

  function collectTabularIds(n: TreeNode): number[] {
    return [...n.files.filter(isTabular).map((f) => f.id), ...Object.values(n.dirs).flatMap(collectTabularIds)]
  }

  const allFileIds = collectFileIds(node)
  const allTabularIds = collectTabularIds(node)
  const allChecked = allFileIds.length > 0 && allFileIds.every((id) => selectedIds.has(id))
  const allVarChecked = allTabularIds.length > 0 && allTabularIds.every((id) => variableIds.has(id))
  const hasTabular = allTabularIds.length > 0

  return (
    <>
      <div className={`${styles.fileRow} ${styles.folderRow}`}>
        <div className={styles.cbCol}>
          <input
            type="checkbox"
            checked={allChecked}
            onChange={(e) => allFileIds.forEach((id) => onToggleFile(id, e.target.checked))}
            aria-label={`Include every file in ${fullPath}`}
          />
        </div>
        <div className={styles.cbCol}>
          {hasTabular
            ? <input
                type="checkbox"
                checked={allVarChecked}
                onChange={(e) => allTabularIds.forEach((id) => onToggleVariable(id, e.target.checked))}
                aria-label={`Include variable metadata for every tabular file in ${fullPath}`}
              />
            : <span className={styles.cbPlaceholder} />
          }
        </div>
        {/* one rail per level: a child always traces back to its parent */}
        {Array.from({ length: depth }, (_, i) => (
          <span key={i} className={styles.rail} />
        ))}
        <button
          className={styles.folderToggle}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={openNow}
          aria-label={`${openNow ? 'Collapse' : 'Expand'} ${fullPath}`}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" style={{ transform: openNow ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform .15s' }}>
            <path d="M3 2L7 5L3 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <svg width="14" height="14" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0, color: 'var(--folder)' }}>
          <path d="M1 3.5C1 2.67 1.67 2 2.5 2H4.5L5.5 3H9.5C10.33 3 11 3.67 11 4.5V8.5C11 9.33 10.33 10 9.5 10H2.5C1.67 10 1 9.33 1 8.5V3.5Z" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1" />
        </svg>
        <span className={styles.folderName} title={fullPath}>{name}</span>
        <span className={styles.lockCol} />
      </div>
      {openNow && (
        <TreeLevel
          node={node}
          files={files}
          selectedIds={selectedIds}
          variableIds={variableIds}
          onToggleFile={onToggleFile}
          onToggleVariable={onToggleVariable}
          depth={depth + 1}
          pathPrefix={pathPrefix}
          query={query}
          defaultOpen={defaultOpen}
          showAll={showAll}
        />
      )}
    </>
  )
}
