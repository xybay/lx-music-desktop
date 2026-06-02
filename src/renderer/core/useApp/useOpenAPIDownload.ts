import { markRaw, onBeforeUnmount } from '@common/utils/vueTools'
import { similar } from '@common/utils/common'
import { QUALITYS } from '@common/constants'
import { search as searchMusic } from '@renderer/store/search/music/action'
import { createDownloadTasks, getDownloadList } from '@renderer/store/download/action'
import { onOpenAPIDownloadAction, sendOpenAPIDownloadResult } from '@renderer/utils/ipc'
import { assertApiSupport } from '@renderer/store/utils'

const parseKeywords = (keywords: string) => {
  let name = keywords.trim()
  let singer = ''
  if (name.includes('-')) {
    const parts = name.split('-').map(part => part.trim()).filter(Boolean)
    name = parts.shift() ?? name
    singer = parts.join(' ')
  }
  return {
    name,
    singer,
  }
}

const normalizeText = (text: string) => text.toLowerCase().replace(/\s+/g, '')

const getMatchScore = (musicInfo: LX.Music.MusicInfo, keywords: string, parsed: ReturnType<typeof parseKeywords>) => {
  const name = musicInfo.name || ''
  const singer = musicInfo.singer || ''
  const fullText = `${name} ${singer}`.toLowerCase()
  const normalizedKeywords = keywords.toLowerCase()
  let score = similar(normalizedKeywords, fullText)

  if (name.toLowerCase() == parsed.name.toLowerCase()) score += 1
  else if (name.toLowerCase().includes(parsed.name.toLowerCase())) score += 0.35

  if (parsed.singer) {
    if (singer.toLowerCase() == parsed.singer.toLowerCase()) score += 0.7
    else if (singer.toLowerCase().includes(parsed.singer.toLowerCase())) score += 0.35
  }

  return score
}

const isConfidentMatch = (musicInfo: LX.Music.MusicInfo, keywords: string, score: number, parsed: ReturnType<typeof parseKeywords>) => {
  const name = normalizeText(musicInfo.name || '')
  const singer = normalizeText(musicInfo.singer || '')
  const keywordText = normalizeText(keywords)
  const keywordName = normalizeText(parsed.name)
  const keywordSinger = normalizeText(parsed.singer)

  if (!keywordName) return false
  if (name == keywordName || keywordText == `${name}${singer}` || keywordText == `${name}-${singer}`) return true
  if (keywordSinger && name.includes(keywordName) && singer.includes(keywordSinger)) return true
  return score >= 0.85 && name.includes(keywordName)
}

const pickBestMusic = (list: LX.Music.MusicInfo[], keywords: string) => {
  const parsed = parseKeywords(keywords)
  let best: LX.Music.MusicInfo | null = null
  let bestScore = -1
  for (const item of list) {
    if (item.source == 'local' || !assertApiSupport(item.source)) continue
    const score = getMatchScore(item, keywords, parsed)
    if (score <= bestScore) continue
    best = item
    bestScore = score
  }
  return {
    musicInfo: best as LX.Music.MusicInfoOnline | null,
    score: bestScore,
    parsed,
  }
}

const pickQuality = (musicInfo: LX.Music.MusicInfoOnline, requestedQuality?: LX.Quality) => {
  const qualitys = musicInfo.meta._qualitys
  if (requestedQuality && qualitys[requestedQuality]) return requestedQuality
  for (const quality of QUALITYS) {
    if (qualitys[quality]) return quality
  }
  return '128k'
}

const toDownloadMusicInfo = (musicInfo: LX.Music.MusicInfoOnline): LX.OpenAPI.DownloadMusicInfo => {
  return {
    id: musicInfo.id,
    name: musicInfo.name,
    singer: musicInfo.singer,
    source: musicInfo.source,
    albumName: musicInfo.meta.albumName,
    interval: musicInfo.interval,
  }
}

const handleDownloadByKeyword = async(data: LX.OpenAPI.DownloadByKeywordRequest): Promise<LX.OpenAPI.DownloadResult> => {
  const source = data.source ?? 'all'
  const list = await searchMusic(data.keywords, 1, source)
  const { musicInfo, score, parsed } = pickBestMusic(list, data.keywords)
  if (!musicInfo) {
    return {
      success: false,
      message: 'Music not found',
    }
  }
  if (!isConfidentMatch(musicInfo, data.keywords, score, parsed)) {
    return {
      success: false,
      message: 'No confident match found',
      matched: toDownloadMusicInfo(musicInfo),
      score,
    }
  }

  markRaw(musicInfo)
  const quality = pickQuality(musicInfo, data.quality)
  if (data.dryRun) {
    return {
      success: true,
      message: 'Matched music',
      matched: toDownloadMusicInfo(musicInfo),
      score,
      quality,
      taskIds: [],
    }
  }
  const beforeIds = new Set((await getDownloadList()).map(task => task.id))
  await createDownloadTasks([musicInfo], quality, data.listId)
  const taskIds = (await getDownloadList())
    .filter(task => !beforeIds.has(task.id) && task.metadata.musicInfo.id == musicInfo.id)
    .map(task => task.id)

  return {
    success: true,
    message: taskIds.length ? 'Download task created' : 'Download task already exists',
    matched: toDownloadMusicInfo(musicInfo),
    score,
    quality,
    taskIds,
  }
}

export default () => {
  const removeListener = onOpenAPIDownloadAction(({ params }) => {
    void handleDownloadByKeyword(params.data).then(result => {
      void sendOpenAPIDownloadResult({
        requestId: params.requestId,
        result,
      })
    }).catch((err: any) => {
      void sendOpenAPIDownloadResult({
        requestId: params.requestId,
        result: {
          success: false,
          message: err.message,
        },
      })
    })
  })

  onBeforeUnmount(() => {
    removeListener()
  })
}
