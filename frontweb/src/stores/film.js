import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export const useFilmStore = defineStore('film', () => {
  const drama = ref(null)
  const currentEpisode = ref(null)
  const storyInput = ref('')
  const scriptContent = ref('')
  /** Độ phân giải đã chọn cho dự án; rỗng = chưa chọn, dùng mặc định theo loại video */
  const videoResolution = ref('')

  const dramaId = computed(() => drama.value?.id ?? null)
  // Nhân vật/đạo cụ/bối cảnh mặc định chỉ hiện tài nguyên của tập này (đổi theo “chọn tập thứ mấy”)
  const characters = computed(() => currentEpisode.value?.characters ?? [])
  const scenes = computed(() => currentEpisode.value?.scenes ?? [])
  const props = computed(() => currentEpisode.value?.props ?? [])
  const storyboards = computed(() => currentEpisode.value?.storyboards ?? [])

  function setDrama(d) {
    drama.value = d
  }

  function setCurrentEpisode(ep) {
    currentEpisode.value = ep
  }

  function setStoryInput(text) {
    storyInput.value = text
  }

  function setScriptContent(text) {
    scriptContent.value = text
  }

  function reset() {
    drama.value = null
    currentEpisode.value = null
    storyInput.value = ''
    scriptContent.value = ''
  }

  return {
    drama,
    currentEpisode,
    storyInput,
    scriptContent,
    videoResolution,
    dramaId,
    characters,
    scenes,
    props,
    storyboards,
    setDrama,
    setCurrentEpisode,
    setStoryInput,
    setScriptContent,
    reset,
  }
})
