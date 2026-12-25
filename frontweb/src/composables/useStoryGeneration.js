import { ElMessage, ElMessageBox } from 'element-plus'
import { dramaAPI } from '@/api/drama'
import { generationAPI } from '@/api/generation'
import { stylePromptMetadataForSave } from '@/constants/styleOptions'
import { GEN_RESOURCE } from '@/stores/generationTaskStore'

/**
 * Gọi AI tạo kịch bản nhiều tập từ tóm tắt truyện và ghi vào drama (giống FilmCreate.onGenerateStory)
 * Tạo và lưu do tác vụ bất đồng bộ ở backend làm, rời trang vẫn được ghi vào CSDL.
 * @returns {Promise<{ ok: boolean, dramaId?: number, episodeCount?: number, error?: string }>}
 */
export async function runGenerateStoryFromPremise({
  premise,
  storyStyle,
  storyType,
  storyEpisodeCount,
  scriptTitle,
  generationStyle,
  customStylePrompt,
  projectAspectRatio,
  store,
  router,
  route,
  loadDrama,
  savedCurrentEpisodeNumber,
  selectedEpisodeId,
  onEpisodeSelect,
  storyGenerating,
  scriptGenerating,
  pollTask,
  replaceRouteWhenNew = true,
  onComplete,
  /** Khi là true thì lưu số tập/tóm tắt xong không gọi loadDrama (cho trang quản lý kịch bản tạo xong router.push thẳng vào trang sáng tác) */
  skipPostLoad = false,
}) {
  const text = (premise || '').trim()
  if (!text) {
    ElMessage.warning('Vui lòng nhập tóm tắt truyện trước')
    return { ok: false }
  }

  // Dự án đã có kịch bản: hỏi trước, không tự ý ghi đè
  let mode = 'append'
  if ((store.drama?.episodes || []).some((e) => String(e.script_content || '').trim())) {
    try {
      await ElMessageBox.confirm(
        'Dự án đã có kịch bản. Bạn muốn thêm truyện mới thành tập tiếp theo, hay thay toàn bộ các tập hiện có?',
        'Tạo kịch bản',
        { confirmButtonText: 'Thêm tập mới', cancelButtonText: 'Thay toàn bộ', distinguishCancelAndClose: true }
      )
    } catch (action) {
      if (action !== 'cancel') return { ok: false }
      mode = 'replace'
    }
  }

  storyGenerating.value = true
  try {
    let dramaId = store.dramaId
    if (!dramaId) {
      const drama = await dramaAPI.create({
        title: scriptTitle || 'Truyện mới',
        description: text,
        genre: storyType || undefined,
        style: generationStyle || undefined,
        metadata: {
          ...stylePromptMetadataForSave(generationStyle, customStylePrompt),
          story_style: storyStyle || undefined,
          aspect_ratio: projectAspectRatio || '16:9',
        },
      })
      store.setDrama(drama)
      dramaId = drama.id
      if (replaceRouteWhenNew && route?.params?.id === 'new' && router) {
        router.replace('/film/' + dramaId)
      }
    }

    const dramaTitle = store.drama?.title || scriptTitle || 'Dự án'
    const meta = {
      dramaId,
      episodeId: store.currentEpisode?.id ?? selectedEpisodeId?.value ?? 0,
      dramaTitle,
      episodeNumber: store.currentEpisode?.episode_number ?? 1,
      resourceType: GEN_RESOURCE.GENERATE_STORY,
      resourceId: Number(dramaId),
      label: `${dramaTitle} Tạo kịch bản`,
    }

    scriptGenerating.value = true
    try {
      const res = await generationAPI.generateStory({
        drama_id: dramaId,
        mode,
        premise: text,
        style: storyStyle || undefined,
        type: storyType || undefined,
        episode_count: storyEpisodeCount || 1,
        title: scriptTitle || undefined,
        summary: text,
        genre: storyType || undefined,
        drama_style: generationStyle || undefined,
        metadata: {
          ...stylePromptMetadataForSave(generationStyle, customStylePrompt),
          story_style: storyStyle || undefined,
          aspect_ratio: projectAspectRatio || '16:9',
        },
      })

      const taskId = res?.task_id
      if (!taskId) {
        ElMessage.error('Không khởi động được tác vụ tạo kịch bản')
        return { ok: false }
      }

      const pollRes = await pollTask(taskId, () => loadDrama?.(), meta)
      if (pollRes?.status !== 'completed') {
        return { ok: false, error: pollRes?.error || 'Tạo kịch bản thất bại' }
      }

      const parsedResult = typeof pollRes?.result === 'string'
        ? (() => { try { return JSON.parse(pollRes.result) } catch { return {} } })()
        : (pollRes?.result || {})
      const firstNumber = parsedResult.first_episode_number || 1
      savedCurrentEpisodeNumber.value = firstNumber

      if (!skipPostLoad) {
        await loadDrama()

        const list = store.drama?.episodes || []
        const firstEp = list.find((e) => Number(e.episode_number) === firstNumber) || list[0]
        if (firstEp) {
          selectedEpisodeId.value = firstEp.id
          onEpisodeSelect(firstEp.id)
        }
      }

      const n = (store.drama?.episodes || []).length || parsedResult.episode_count || 1
      if (!skipPostLoad) {
        ElMessage.success(n > 1 ? `Đã tạo kịch bản, tổng ${n} tập, đang mở tập ${firstNumber}` : 'Đã tạo và lưu kịch bản')
      } else {
        ElMessage.success(n > 1 ? `Đã tạo kịch bản, tổng ${n} tập` : 'Đã tạo và lưu kịch bản')
      }
      if (typeof onComplete === 'function') {
        onComplete({ episodeCount: n, dramaId })
      }
      return { ok: true, dramaId, episodeCount: n }
    } catch (e) {
      ElMessage.error(e.message || 'Tạo kịch bản thất bại')
      return { ok: false, error: e.message }
    } finally {
      scriptGenerating.value = false
    }
  } catch (e) {
    ElMessage.error(e.message || 'Tạo truyện thất bại')
    return { ok: false, error: e.message }
  } finally {
    storyGenerating.value = false
  }
}
