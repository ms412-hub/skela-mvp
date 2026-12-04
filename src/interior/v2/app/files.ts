// 파일 만들기·저장 (이미지 Blob, ZIP, 저장 버튼)
import { makeZip, type ZipEntry } from '../zip.ts'
import { toast } from './dom.ts'

export const toBlob = (cv: HTMLCanvasElement, type: string) => new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('이미지를 만들지 못했어요.'))), type, 0.92))
export const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
// 파일 저장: claude.ai에서는 downloads 기능(저장 확인 창), 일반 웹사이트에서는 브라우저 다운로드
type DownloadsApi = { save: (r: { filename: string; data: Blob }) => Promise<{ status: string }> }
let downloadsApi: DownloadsApi | null = null
const claudeRt = (window as unknown as { claude?: { use?: (n: string) => Promise<unknown> } }).claude
// claude.ai 안에서는 downloads 기능으로 저장한다(없으면 브라우저 다운로드)
export function initDownloads() {
  claudeRt?.use?.('downloads').then((d) => { downloadsApi = (d as DownloadsApi) ?? null }).catch(() => { downloadsApi = null })
}
export async function saveFile(blob: Blob, name: string) {
  window.dispatchEvent(new CustomEvent('archi-save', { detail: name })) // 손님 부탁 미션: 내보냈는지
  if (downloadsApi) {
    try {
      const r = await downloadsApi.save({ filename: name, data: blob })
      toast(r.status === 'delivered' ? '파일을 보냈어요.' : `${name}을(를) 저장했어요.`)
    } catch (e) {
      const code = (e as { code?: string }).code
      toast(code === 'declined' ? '저장을 취소했어요.' : code === 'rate_limited' ? '저장 창이 이미 열려 있어요. 잠시 뒤 다시 눌러주세요.' : code === 'host_unavailable' ? '이 앱에서는 저장할 수 없어요. 브라우저나 컴퓨터에서 열어주세요.' : '여기서는 저장할 수 없어요.')
    }
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
export function dlLink(blob: Blob, name: string, label?: string) {
  const b = document.createElement('button')
  b.type = 'button'; b.className = 'rs-btn primary'
  b.textContent = label ?? `저장 · ${name} (${kb(blob.size)})`
  b.title = name
  b.addEventListener('click', () => saveFile(blob, name))
  return b
}
export async function zipBlob(files: { name: string; blob: Blob | string }[]): Promise<Blob> {
  const enc = new TextEncoder()
  const entries: ZipEntry[] = []
  for (const f of files) entries.push({ name: f.name, data: typeof f.blob === 'string' ? enc.encode(f.blob) : new Uint8Array(await f.blob.arrayBuffer()) })
  return new Blob([makeZip(entries)], { type: 'application/zip' })
}
