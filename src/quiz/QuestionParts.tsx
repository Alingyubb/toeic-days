import { useEffect, type FormEvent } from 'react'
import { FavoriteButton, SlowToggle, SpeakButton } from '@/components/WordParts'
import { listeningTrack } from '@/lib/tracks'
import { canSpeak, speak, speakLines } from '@/lib/speech'
import { topicLabel, type QuizItem, type Stimulus } from './items'

export const LETTERS = ['A', 'B', 'C', 'D']

const playStimulus = (stimulus: Stimulus, group: readonly QuizItem[], slowly?: boolean) => {
  if (stimulus.type !== 'audio') return
  speakLines(listeningTrack({ ...stimulus, options: group[0]!.options }), slowly)
}

/** 用 | 分隔的文字顯示成表格，其餘照原樣換行 */
export function DocumentText({ text }: { text: string }) {
  const blocks: { table: boolean; lines: string[] }[] = []
  for (const line of text.split('\n')) {
    const table = line.includes(' | ')
    const last = blocks.at(-1)
    if (last && last.table === table) last.lines.push(line)
    else blocks.push({ table, lines: [line] })
  }
  return (
    <div className="font-en grid gap-2 leading-relaxed" lang="en">
      {blocks.map((block, i) =>
        block.table ? (
          <div key={i} className="overflow-x-auto">
            <table className="w-full text-left">
              <tbody>
                {block.lines.map((line, row) => (
                  <tr key={row} className="border-b border-line">
                    {line.split(' | ').map((cell, column) => <td key={column} className={`py-1.5 pr-4 align-top ${row === 0 ? 'font-semibold' : ''}`}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p key={i} className="whitespace-pre-line">{block.lines.join('\n').trim()}</p>
        ),
      )}
    </div>
  )
}

export function StimulusView({ stimulus, group, revealed, autoPlay = true, exam = false }: {
  stimulus: Stimulus
  group: readonly QuizItem[]
  /** 作答後才顯示逐字稿和翻譯 */
  revealed: boolean
  autoPlay?: boolean
  /** 考試固定用正常速度 */
  exam?: boolean
}) {
  const play = () => playStimulus(stimulus, group, exam ? false : undefined)
  useEffect(() => {
    if (autoPlay) play()
    // 只在題組第一次出現時自動播放
  }, [stimulus.id])

  if (stimulus.type === 'document')
    return (
      <div className="grid gap-3">
        {stimulus.documents.map((doc, i) => (
          <section key={i} className="card p-5" aria-label={stimulus.documents.length > 1 ? `文章 ${i + 1}` : '文章'}><DocumentText text={doc.text} /></section>
        ))}
        {revealed && <Translation text={stimulus.zh} />}
      </div>
    )
  return (
    <section className="card grid gap-4 p-5" aria-label="聽力">
      {stimulus.photo && <img src={stimulus.photo.file} alt={revealed ? stimulus.photo.alt : '題目照片'} className="max-h-96 w-full rounded-xl object-contain" />}
      {stimulus.graphic && <div className="rounded-xl border border-line p-4"><DocumentText text={stimulus.graphic} /></div>}
      {canSpeak ? (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" onClick={play}>{autoPlay ? '再聽一次' : '播放'}</button>
          {!exam && <SlowToggle />}
        </div>
      ) : (
        <p className="text-warn">這個瀏覽器不能播放發音，請改用 Chrome、Edge 或 Safari。</p>
      )}
      {revealed && stimulus.part !== 1 && <Script stimulus={stimulus} />}
      {revealed && <Translation text={stimulus.zh} />}
    </section>
  )
}

function Script({ stimulus }: { stimulus: Extract<Stimulus, { type: 'audio' }> }) {
  const label: Record<string, string> = { W1: '女', W2: '女 2', M1: '男', M2: '男 2' }
  const several = new Set(stimulus.script.map((l) => l.speaker)).size > 1
  return (
    <div className="grid gap-1">
      {stimulus.script.map((line, i) => (
        <p key={i} className="font-en" lang="en">{several && <span className="mr-2 font-sans text-sm text-ink-2" lang="zh-Hant">{label[line.speaker]}</span>}{line.text}</p>
      ))}
    </div>
  )
}

const Translation = ({ text }: { text: string }) => (
  <details>
    <summary className="cursor-pointer font-semibold text-brand">看中文翻譯</summary>
    <p className="pt-2 whitespace-pre-line text-ink-2">{text}</p>
  </details>
)

export function QuestionView({ item, number, choice, right, revealed, onChoose }: {
  item: QuizItem
  number: number | null
  choice: string | undefined
  right: boolean
  revealed: boolean
  onChoose?: (choice: string) => void
}) {
  // 單字或例句的聽力題：一出現就播放
  const audio = item.wordMode === 'listen' ? item.word?.word : item.wordMode === 'sentence' ? item.sentence : undefined
  useEffect(() => {
    if (audio && onChoose) speak(audio)
  }, [audio])
  const spell = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const input = String(new FormData(event.currentTarget).get('answer')).trim()
    if (input) onChoose?.(input)
  }
  const english = item.wordMode !== 'zh-en' && item.wordMode !== 'spell'
  const chineseOptions = item.wordMode === 'en-zh' || audio !== undefined

  return (
    <section className="card grid gap-4 p-5" aria-label={number ? `第 ${number} 題` : '題目'}>
      {audio && !revealed && (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" onClick={() => speak(audio)}>再聽一次</button>
          <SlowToggle />
        </div>
      )}
      {item.hint && <p className="text-ink-2">{item.hint}</p>}
      {item.prompt && (
        <p className={`${english ? 'font-en' : ''} ${item.word && !item.sentence ? 'text-2xl font-bold' : 'text-lg font-medium'}`} lang={english ? 'en' : undefined}>
          {number && `${number}. `}{item.prompt}
        </p>
      )}
      {!item.prompt && number && <p className="font-en text-lg font-medium">{number}.</p>}
      {item.input === 'spelling' && !revealed && (
        <form className="flex gap-2" onSubmit={spell}>
          <input name="answer" aria-label="拼出英文" placeholder={`${item.answer[0]} 開頭，${item.answer.length} 個字元`} maxLength={80}
            className="field font-en text-lg" lang="en" autoFocus autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          <button className="btn btn-primary shrink-0">送出</button>
        </form>
      )}
      {item.input === 'choice' && (
        <div className="grid gap-2" role="group" aria-label="選項">
          {item.options.map((option, i) => {
            const state = !revealed ? (choice === option ? 'picked' : 'idle') : option === item.answer ? 'right' : choice === option ? 'wrong' : 'idle'
            return (
              <button key={option} className="option" data-state={state} disabled={revealed} aria-pressed={choice === option} onClick={() => onChoose?.(option)}>
                <span className="font-en font-semibold">{LETTERS[i]}</span>
                {(!item.audioOptions || revealed) && <span className={chineseOptions ? '' : 'font-en'}>{option}</span>}
                {state === 'right' && <span className="ml-auto shrink-0 font-semibold text-good">正解</span>}
                {state === 'wrong' && <span className="ml-auto shrink-0 font-semibold text-bad">你的答案</span>}
              </button>
            )
          })}
        </div>
      )}
      {revealed && (
        <div className="grid gap-1 border-t border-line pt-3">
          <div className="flex items-center gap-1" role="status">
            <p className={`grow font-bold ${right ? 'text-good' : 'text-bad'}`}>{right ? '答對了' : choice ? '答錯了' : '沒有作答'}</p>
            {item.word && <><SpeakButton text={item.sentence ?? item.word.word} label={item.sentence ? '播放例句' : undefined} /><FavoriteButton word={item.word} /></>}
          </div>
          {item.input === 'spelling' && !right && (
            <p>正確拼法是 <span className="font-en font-semibold" lang="en">{item.answer}</span>{choice && <>，你寫的是 <span className="font-en text-bad" lang="en">{choice}</span></>}</p>
          )}
          <p className="whitespace-pre-line text-ink-2">{item.explain}</p>
          {item.optionNotes && <p className="text-ink-2">{item.optionNotes}</p>}
        </div>
      )}
    </section>
  )
}

/** 各題型答對比例，最弱的排在最前面 */
export function topicScores(items: readonly QuizItem[], isRight: (item: QuizItem) => boolean) {
  const topics = new Map<string, { label: string; total: number; right: number }>()
  for (const item of items) {
    const label = topicLabel(item.skill, item.part)
    const topic = topics.get(label) ?? { label, total: 0, right: 0 }
    topic.total++
    if (isRight(item)) topic.right++
    topics.set(label, topic)
  }
  return [...topics.values()].sort((a, b) => a.right / a.total - b.right / b.total)
}
