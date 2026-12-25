/** Bản ghi khung cuối cảnh trước, nếu nó đang là khung đầu của phân cảnh này; đổi khung đầu sang ảnh khác là hết nối */
export function linkedTailFrame(sb, images) {
  if (sb?.first_frame_image_id == null || !Array.isArray(images)) return null
  const bound = images.find((i) => Number(i.id) === Number(sb.first_frame_image_id))
  return bound?.provider === 'tail-frame' ? bound : null
}

export function isTailFrameLinked(sb, images) {
  return !!linkedTailFrame(sb, images)
}

/**
 * Prompt đánh số theo từng ô (bối cảnh, nhân vật, đạo cụ) kể cả khi hai ô dùng chung một ảnh.
 * Khi gửi, mỗi ảnh chỉ đi một lần nên phải đổi số theo; số không ứng với ảnh nào thì bỏ.
 */
export function uniqueOmniRefs(slotUrls, prompt, max = 10) {
  const refs = [...new Set(slotUrls.filter(Boolean))].slice(0, max)
  const text = String(prompt || '')
  if (!refs.length) return { refs, prompt: text }
  const renumbered = text.replace(/(?:@ảnh(\d+)|<IMAGE_(\d+)>)( ?)/g, (m, a, b, space) => {
    const n = refs.indexOf(slotUrls[Number(a || b) - 1]) + 1
    if (!n) return ''
    return (a ? `@ảnh${n}` : `<IMAGE_${n}>`) + space
  })
  return { refs, prompt: renumbered }
}

/**
 * Prompt và ảnh gửi đi của cảnh toàn năng.
 * API video chỉ nhận hoặc khung đầu, hoặc ảnh tham chiếu. Đã nối khung cuối cảnh trước thì gửi đúng khung đó làm khung đầu
 * như chế độ truyền thống, không kèm ảnh tham chiếu; prompt gọi tên thay cho @ảnhN vì các ảnh đó không còn được gửi.
 * slots: [{ kind, name, url }] xếp theo số @ảnhN.
 */
export function omniVideoInput({ slots, prompt, tailUrl }) {
  if (!tailUrl) {
    const { refs, prompt: text } = uniqueOmniRefs(slots.map((s) => s.url), prompt)
    return {
      prompt: text,
      images: {
        image_url: undefined,
        first_frame_url: undefined,
        last_frame_url: undefined,
        reference_image_urls: refs.length ? refs : undefined,
      },
    }
  }
  const text = String(prompt || '').replace(/(?:@ảnh(\d+)|<IMAGE_(\d+)>)( ?)/g, (m, a, b, space, offset, all) => {
    const slot = slots[Number(a || b) - 1]
    if (!slot) return ''
    const name = slot.kind === 'scene' ? 'khung hình đầu' : slot.name
    // "Dế Mèn @ảnh2" đã có tên đứng trước thì không lặp lại
    return all.slice(0, offset).endsWith(name + ' ') ? '' : name + space
  })
  return {
    prompt: text,
    images: { image_url: tailUrl, first_frame_url: tailUrl, last_frame_url: undefined, reference_image_urls: undefined },
  }
}
