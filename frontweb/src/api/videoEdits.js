import request from '@/utils/request'

const base = (episodeId) => `/episodes/${episodeId}/video-edit`

export const videoEditAPI = {
  get: (episodeId) => request.get(base(episodeId)),
  save: (episodeId, revision, document) => request.put(base(episodeId), { revision, document }),
  sync: (episodeId, revision, reset = false) => request.post(`${base(episodeId)}/sync`, { revision, reset }),
  retime: (episodeId, revision) => request.post(`${base(episodeId)}/retime`, { revision }),
  waveform: (episodeId) => request.get(`${base(episodeId)}/waveform`),
  voices: (episodeId, items, speed) => request.post(`${base(episodeId)}/voices`, { items, speed }),
  shorten: (episodeId, text, seconds) => request.post(`${base(episodeId)}/shorten`, { text, seconds }),
  caption: (episodeId) => request.post(`${base(episodeId)}/caption`),
  export: (episodeId, revision, range) => request.post(`${base(episodeId)}/export`, { revision, ...range }),
  srtUrl: (episodeId) => `/api/v1${base(episodeId)}/srt`,
}
