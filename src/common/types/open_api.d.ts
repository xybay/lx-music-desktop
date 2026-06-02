declare namespace LX {
  namespace OpenAPI {
    interface Status {
      status: boolean
      message: string
      address: string
    }
    interface EnableServer {
      enable: boolean
      port: string
      bindLan: boolean
    }
    interface DownloadByKeywordRequest {
      keywords: string
      quality?: LX.Quality
      source?: LX.OnlineSource | 'all'
      listId?: string
      dryRun?: boolean
    }
    interface DownloadMusicInfo {
      id: string
      name: string
      singer: string
      source: LX.Source
      albumName: string
      interval: string | null
    }
    interface DownloadResult {
      success: boolean
      message: string
      matched?: DownloadMusicInfo
      score?: number
      quality?: LX.Quality
      taskIds?: string[]
    }
    interface DownloadActionRequest {
      requestId: string
      data: DownloadByKeywordRequest
    }
    interface DownloadActionResult {
      requestId: string
      result: DownloadResult
    }

    interface ActionBase <A> {
      action: A
    }
    interface ActionData<A, D> extends ActionBase<A> {
      data: D
    }
    type Action<A, D = undefined> = D extends undefined ? ActionBase<A> : ActionData<A, D>

    type Actions = Action<'status'>
    | Action<'enable', EnableServer>

  }
}
