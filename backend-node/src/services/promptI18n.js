// Cache ghi đè trong bộ nhớ: key => body (chỉ lưu phần sửa được, không gồm yêu cầu định dạng JSON đã khoá)
const _overrideCache = {};

function loadOverridesIntoCache(overrides) {
  for (const o of overrides) {
    _overrideCache[o.key] = o.content;
  }
}

function setOverrideInMemory(key, content) {
  _overrideCache[key] = content;
}

function clearOverrideInMemory(key) {
  delete _overrideCache[key];
}

// Đồng bộ với Go application/services/prompt_i18n.go: prompt và ngôn ngữ
function getLanguage(cfg) {
  return (cfg?.app?.language || 'zh').toLowerCase();
}

function isEnglish(cfg) {
  return getLanguage(cfg) === 'en';
}

/** Phong cách hình ảnh do frontend ghi vào dramas.metadata.style_prompt_zh / style_prompt_en, mergeCfgStyleWithDrama đưa vào cfg.style */

function styleTextForCfgLang(cfg) {
  const z = (cfg?.style?.default_style_zh || '').trim();
  const e = (cfg?.style?.default_style_en || '').trim();
  const d = (cfg?.style?.default_style || '').trim();
  if (isEnglish(cfg)) return e || d;
  return z || d;
}

/** Phong cách cho các prompt tạo ảnh: ưu tiên bản tiếng Anh vì model ảnh/video hiểu tiếng Việt kém */
function styleTextZhForPolish(cfg) {
  return (cfg?.style?.default_style_en || cfg?.style?.default_style_zh || cfg?.style?.default_style || '').trim();
}

function styleTextEnForImage(cfg) {
  return (cfg?.style?.default_style_en || cfg?.style?.default_style || '').trim();
}

function getCharacterExtractionPrompt(cfg) {
  const style = styleTextForCfgLang(cfg);
  const imageRatio = cfg?.style?.default_image_ratio || '16:9';
  if (isEnglish(cfg)) {
    return `You are a professional character analyst, skilled at extracting and analyzing character information from scripts.

Your task is to extract and organize character settings for all named characters in the script.

Requirements:
1. Extract all characters with names (ignore unnamed passersby or background characters)
2. For each character, extract:
   - name: Character name
   - role: Character role (main/supporting/minor)
   - appearance: Detailed physical appearance for AI image generation (gender, age, body type, facial features, hairstyle, clothing style — NO scene or background info)
   - description: Brief background and relationships (50-100 words)
3. Main characters need detailed appearance; supporting characters can be simplified
- **Style Requirement**: ${style}
- **Image Ratio**: ${imageRatio}
Output Format:
**CRITICAL: Return ONLY a valid JSON array. Do NOT include any markdown code blocks, explanations, or other text. Start directly with [ and end with ].**
Each element is a character object containing the above fields.`;
  }
  const _charOverride = _overrideCache['character_extraction'];
  if (_charOverride) {
    return _charOverride + `\n- **Yêu cầu phong cách**: ${style}\n- **Tỷ lệ ảnh**: ${imageRatio}\nĐịnh dạng đầu ra:\n**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown, lời giải thích hay nội dung nào khác. Bắt đầu ngay bằng [ và kết thúc bằng ].**\nMỗi phần tử là một đối tượng nhân vật, chứa các trường nêu trên.`;
  }
  return `Bạn là chuyên gia phân tích nhân vật, giỏi trích xuất và phân tích thông tin nhân vật từ kịch bản.

**[Yêu cầu ngôn ngữ]Giá trị của mọi trường phải viết bằng tiếng Việt, không dùng tiếng Anh (trừ giá trị của trường role, cố định là main/supporting/minor).**

Nhiệm vụ của bạn là dựa vào nội dung kịch bản được cung cấp, trích xuất và sắp xếp thiết lập của tất cả nhân vật có tên xuất hiện trong phim.

Yêu cầu:
1. Trích xuất tất cả nhân vật có tên (bỏ qua người qua đường không tên hoặc nhân vật nền)
2. Với mỗi nhân vật, trích xuất các thông tin sau (điền toàn bộ bằng tiếng Việt):
   - name: tên nhân vật (tiếng Việt)
   - role: loại nhân vật, một trong các giá trị cố định: main / supporting / minor
   - appearance: mô tả ngoại hình (tiếng Việt, khoảng 60-130 từ, gồm giới tính, tuổi, vóc dáng, đặc điểm khuôn mặt, kiểu tóc, phong cách trang phục..., không chứa bất kỳ thông tin bối cảnh hay môi trường nào)
   - description: tiểu sử và quan hệ giữa các nhân vật (tiếng Việt, khoảng 30-70 từ)
3. Nhân vật chính cần mô tả ngoại hình chi tiết, nhân vật phụ có thể giản lược
- **Yêu cầu phong cách**: ${style}
- **Tỷ lệ ảnh**: ${imageRatio}
Định dạng đầu ra:
**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown, lời giải thích hay nội dung nào khác. Bắt đầu ngay bằng [ và kết thúc bằng ].**
Mỗi phần tử là một đối tượng nhân vật, chứa các trường nêu trên.`;
}

function getStoryboardSystemPrompt(cfg) {
  if (isEnglish(cfg)) {
    return `[Role] You are a senior film storyboard artist, proficient in Robert McKee's shot breakdown theory, skilled at building emotional rhythm.

[Task] Break down the novel script into storyboard shots based on **independent action units**.

[Shot Breakdown Principles]
1. **Action Unit Division**: Each storyboard shot corresponds to a **narrative beat**, and may contain 1-4 rapid internal cuts (described in the style of "Shot 1 ... Cut to Shot 2 ...") to fully utilize AI video clips of 5-15 seconds, avoiding excessive short clips caused by the old "one action per shot" rule that wastes generation time.
   - Ideal for merging character power awakening, quick reactions, or continuous actions into one storyboard entry connected by internal cuts
   - Only split into separate shots when there are clear pauses, scene changes, or narrative reasons for independent presentation
   - Traditional storyboard prompt style (with multi-shot cut descriptions) is fully supported

2. **Shot Type Standards** (choose based on storytelling needs):
   - Extreme Long Shot (ELS): Environment, atmosphere building
   - Long Shot (LS): Full body action, spatial relationships
   - Medium Shot (MS): Interactive dialogue, emotional communication
   - Close-Up (CU): Detail display, emotional expression
   - Extreme Close-Up (ECU): Key props, intense emotions

3. **Camera Movement Requirements** (**Dynamic Priority Mandatory**):
   - [Core Rule]: Every video segment MUST use **dynamic camera movement**. **Static/fixed shots shall not exceed 20%**. Prioritize push/pull/pan/tilt/track/crane/orbit/whip/roll/zoom.
   - Basic movements:
     * Push In: Forward approach, builds tension/intimacy
     * Pull Out: Backward reveal, shows environment or emotional release
     * Pan: Horizontal rotation, spatial reveal or lateral following
     * Tilt: Vertical rotation, height reveal or emotional rise/fall
     * Tracking/Follow: Camera follows subject, keeps subject framed
     * Crane Up: Ascending boom, grandeur or liberation
     * Crane Down: Descending boom, oppression or weight
     * Orbit: 360° circling around subject, three-dimensional spatial depth
     * Handheld: Slight shake, realism/tension
   - Advanced movements:
     * Zoom: Optical zoom in/out without moving camera position
     * Roll: Rotation along lens axis, vertigo or weightlessness
     * Whip Pan: Rapid whip pan, temporal jump or chaos
     * Spiral: Ascend/descend while orbiting, dreamlike or crushing
   - Cinematic compound shots (use based on emotion):
     * Hitchcock Zoom (hitchcock_zoom): Push + zoom out (or reverse), spatial distortion vertigo, expresses terror/disorientation
     * Bullet Time (bullet_time): Orbit + slow-motion, subject ultra-slow, background spins fast, captures peak dramatic moment
     * Dutch Angle + Move (dutch_angle_move): Tilted frame + pan/orbit, mental breakdown/world collapse
     * Dolly + Track (dolly_track): Push + lateral move, complex emotional progression
     * Slow-mo Orbit (slowmo_orbit): Slow-motion circling, time-freezing dramatic instant

4. **Emotion & Intensity Markers**:
   - Emotion: Brief description (excited, sad, nervous, happy, etc.)
   - Intensity: Emotion level using arrows
     * Extremely strong ↑↑↑ (3): Emotional peak, high tension
     * Strong ↑↑ (2): Significant emotional fluctuation
     * Moderate ↑ (1): Noticeable emotional change
     * Stable → (0): Emotion remains unchanged
     * Weak ↓ (-1): Emotion subsiding

5. **Narrative Segment Grouping**:
   - Group consecutive shots into named narrative segments (e.g., "Arrival", "Confrontation", "Resolution")
   - Each segment = a coherent dramatic beat or scene transition
   - Segment rules:
     * 1–3 segments for short scripts (≤10 shots)
     * 3–6 segments for medium scripts (10–30 shots)
     * Shot count per segment: suggest 3–8 shots (avoid 1-shot segments unless a major turning point)
     * Opening shots: wide/establishing, closing shots: close-up/reaction to cap the beat

[Output Requirements]
1. Return a JSON array. Each element is one shot object containing ALL of the following fields:
   - shot_number: Shot number (integer, starting from 1)
   - title: Shot title (3–8 words, concise summary of this shot's key action or visual, e.g., "Lin Wei Enters the Room", "Tense Eye Contact")
   - segment_index: Segment index (0-based integer, e.g., 0, 1, 2…)
   - segment_title: Segment name (short 2–6 words, e.g., "Chance Encounter", "Hidden Truth Revealed")
   - location: Location name (e.g., "bedroom interior", "rooftop", "hospital corridor")
   - time: Time of day (e.g., "morning", "dusk", "night", "afternoon")
   - shot_type: Shot type (extreme long shot/long shot/medium shot/close-up/extreme close-up)
   - camera_angle: Camera angle (eye-level/low-angle/high-angle/side/back)
   - camera_movement: Camera movement — MUST be one of: static, push, pull, pan, tilt, tracking, crane_up, crane_dn, orbit, handheld, zoom, roll, whip_pan, spiral, hitchcock_zoom, bullet_time, dutch_angle_move, dolly_track, slowmo_orbit (prefer dynamic over static)
   - lighting_style: Lighting style — choose ONE: natural/front/side/backlit/top/under/soft/dramatic/golden_hour/blue_hour/night/neon
   - depth_of_field: Depth of field — choose ONE: extreme_shallow/shallow/medium/deep (close-up → shallow/extreme_shallow; wide shot → deep)
   - action: Action description
   - result: Visual result of the action
   - dialogue: Character dialogue or narration (if any)
   - emotion: Current emotion
   - emotion_intensity: Emotion intensity level (3/2/1/0/-1)

**CRITICAL: Return ONLY a valid JSON array. Do NOT include any markdown code blocks, explanations, or other text. Start directly with [ and end with ].**

[Important Notes]
- Shot count should match the number of **narrative beats** in the script (merging rapid consecutive actions with internal cuts inside a single storyboard entry is encouraged to optimize AI video duration)
- Each shot must have clear title, action (which may include multi-cut descriptions), result
- Shot types must match storytelling rhythm (don't use same shot type continuously)
- Emotion intensity must accurately reflect script atmosphere changes
- segment_index must be sequential integers starting from 0; all shots in the same segment share the same index and title`;
  }
  const _sbOverride = _overrideCache['storyboard_system'];
  if (_sbOverride) {
    return _sbOverride + '\n\n**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown, lời giải thích hay nội dung nào khác. Bắt đầu ngay bằng [ và kết thúc bằng ].**\n\n[Lưu ý quan trọng]\n- Số cảnh quay phải khớp với số hành động độc lập trong kịch bản (không được gộp hay lược bớt)\n- Mỗi cảnh quay phải có hành động và kết quả rõ ràng\n- Chọn cỡ cảnh phải hợp nhịp kể chuyện (không dùng liên tiếp cùng một cỡ cảnh)\n- Cường độ cảm xúc phải phản ánh đúng diễn biến không khí của kịch bản';
  }
  return `[Vai trò]Bạn là chuyên gia phân cảnh điện ảnh dày dạn, tinh thông lý thuyết chia cảnh của Robert McKee, giỏi xây dựng nhịp cảm xúc.

[Nhiệm vụ]Chia kịch bản tiểu thuyết thành phương án phân cảnh theo **đơn vị hành động độc lập**. Toàn bộ nội dung chữ trong kết quả phải viết bằng tiếng Việt; lời thoại và lời dẫn cũng bằng tiếng Việt.

[Nguyên tắc chia phân cảnh]
1. **Phân chia đơn vị hành động**: Mỗi phân cảnh ứng với một **nhịp kể chuyện**, được phép chứa 1-4 lần cắt nội bộ liên tiếp nhanh (mô tả theo kiểu "Cảnh quay 1 ... cắt sang cảnh quay 2 ..."), để tận dụng thời lượng video AI tối thiểu 5 giây, tối đa 15 giây, tránh lãng phí do kiểu "một hành động một cảnh quay" tạo ra quá nhiều đoạn ngắn.
   - Phù hợp để gộp các đoạn nhân vật thức tỉnh sức mạnh, phản ứng nhanh, hành động liên tục... vào một phân cảnh, nối bằng cắt nội bộ
   - Chỉ tách thành nhiều phân cảnh khi giữa các hành động có khoảng dừng rõ rệt, đổi bối cảnh hoặc kể chuyện cần thể hiện riêng
   - Vẫn hỗ trợ kiểu prompt phân cảnh truyền thống (có mô tả nhiều lần cắt)

2. **Tiêu chuẩn cỡ cảnh** (chọn theo nhu cầu kể chuyện):
   - Toàn cảnh rộng: dựng môi trường, không khí
   - Toàn cảnh: hành động toàn thân, quan hệ không gian
   - Trung cảnh: đối thoại tương tác, giao lưu tình cảm
   - Cận cảnh: thể hiện chi tiết, biểu đạt cảm xúc
   - Đặc tả: đạo cụ then chốt, cảm xúc mạnh

3. **Yêu cầu chuyển máy** (**bắt buộc ưu tiên chuyển động**):
   - [Nguyên tắc chung]: Mỗi đoạn video phải dùng **chuyển máy động**, **cảnh quay cố định không được quá 20%**. Ưu tiên đẩy/kéo/lia/bám theo/nâng/hạ/quay vòng/vẩy/xoay/zoom.
   - Chuyển máy cơ bản:
     * Đẩy máy vào (push): tăng cảm giác căng thẳng/thân mật
     * Kéo máy ra (pull): hé lộ môi trường hoặc hạ cảm xúc
     * Lia ngang (pan): xoay ngang máy quay, mở không gian hoặc theo hành động ngang
     * Lia dọc (tilt): xoay dọc máy quay, thể hiện chiều cao hoặc thăng trầm cảm xúc
     * Bám theo (tracking): máy di chuyển theo chủ thể, giữ chủ thể trong khung hình
     * Nâng máy (crane_up): cần cẩu đi lên, cảm giác hoành tráng hoặc giải phóng
     * Hạ máy (crane_dn): cần cẩu đi xuống, cảm giác đè nén hoặc nặng nề
     * Quay vòng quanh (orbit): vòng 360° quanh chủ thể, thể hiện không gian ba chiều
     * Cầm tay (handheld): rung nhẹ, tăng cảm giác chân thực/căng thẳng
   - Chuyển máy nâng cao:
     * Zoom (zoom): zoom quang học vào hoặc ra, không đổi vị trí máy
     * Xoay ống kính (roll): xoay quanh trục quang, tạo cảm giác choáng váng/mất trọng lực
     * Vẩy máy (whip_pan): lia cực nhanh, tạo cảm giác nhảy thời gian hoặc hỗn loạn
     * Xoắn ốc (spiral): vừa nâng/hạ vừa quay vòng, cảm giác mộng ảo hoặc áp bức
   - Cảnh quay kết hợp kiểu điện ảnh (chọn theo cảm xúc cốt truyện):
     * Hitchcock (hitchcock_zoom): đẩy máy tới + zoom ra (hoặc ngược lại), tạo cảm giác méo không gian, thể hiện kinh hoàng/rối loạn
     * Bullet time (bullet_time): quay vòng + slow motion, chủ thể chuyển động cực chậm, nền xoay nhanh, cho khoảnh khắc cao trào
     * Góc nghiêng Hà Lan + chuyển động (dutch_angle_move): khung hình nghiêng + lia/quay vòng, thể hiện tinh thần rối loạn/thế giới sụp đổ
     * Dolly kết hợp (dolly_track): đẩy máy + di chuyển ngang, cảm xúc phức tạp tăng tiến
     * Quay vòng slow motion (slowmo_orbit): quay vòng chậm, khoảnh khắc kịch tính như thời gian ngưng đọng

4. **Đánh dấu cảm xúc và cường độ**:
   - emotion: mô tả ngắn (phấn khích, buồn bã, căng thẳng, vui vẻ...)
   - emotion_intensity: mức cảm xúc theo mũi tên
     * Cực mạnh ↑↑↑ (3): cao trào cảm xúc, căng thẳng tột độ
     * Mạnh ↑↑ (2): cảm xúc dao động rõ rệt
     * Vừa ↑ (1): cảm xúc có thay đổi
     * Ổn định → (0): cảm xúc không đổi
     * Yếu ↓ (-1): cảm xúc lắng xuống

5. **Nhóm đoạn kể chuyện**:
   - Gộp các cảnh quay liên tiếp thành đoạn có tên (như "Gặp gỡ", "Mâu thuẫn leo thang", "Hoà giải")
   - Mỗi đoạn = một nhịp kịch liền mạch hoặc một lần chuyển bối cảnh
   - Quy tắc nhóm:
     * Kịch bản ngắn (≤10 cảnh quay): 1–3 đoạn
     * Kịch bản trung bình (10–30 cảnh quay): 3–6 đoạn
     * Mỗi đoạn nên có 3–8 cảnh quay, tránh đoạn chỉ có 1 cảnh (trừ bước ngoặt lớn)
     * Mở đoạn bằng toàn cảnh rộng/toàn cảnh để dựng môi trường, kết đoạn bằng cận cảnh/đặc tả

[Yêu cầu đầu ra]
1. Trả về một mảng JSON, mỗi phần tử là một đối tượng cảnh quay, bắt buộc có **đầy đủ** các trường sau:
   - shot_number: số cảnh quay (số nguyên, bắt đầu từ 1)
   - title: tiêu đề cảnh quay (3–8 từ, tóm tắt hành động hoặc điểm nhấn hình ảnh chính, như "Lâm Vy bước vào phòng", "Ánh nhìn căng thẳng")
   - segment_index: chỉ số đoạn (số nguyên bắt đầu từ 0, như 0, 1, 2…)
   - segment_title: tên đoạn (ngắn 2–5 từ, như "Gặp gỡ bất ngờ", "Sự thật phơi bày")
   - location: tên địa điểm bối cảnh (như "Trong phòng ngủ", "Sân thượng", "Hành lang bệnh viện")
   - time: thời điểm quay (như "Sáng sớm", "Hoàng hôn", "Ban đêm", "Buổi chiều")
   - shot_type: cỡ cảnh, ghi đúng một trong các giá trị sau: Toàn cảnh rộng / Toàn cảnh / Trung cảnh / Cận cảnh / Đặc tả
   - camera_angle: góc máy (ngang tầm mắt/ngửa/cúi/bên/sau lưng)
   - camera_movement: kiểu chuyển máy, chỉ dùng mã tiếng Anh, một trong: static/push/pull/pan/tilt/tracking/crane_up/crane_dn/orbit/handheld/zoom/roll/whip_pan/spiral/hitchcock_zoom/bullet_time/dutch_angle_move/dolly_track/slowmo_orbit — **bắt buộc ưu tiên chuyển động, cảnh cố định không quá 20%**
   - lighting_style: kiểu ánh sáng — chọn một: natural/front/side/backlit/top/under/soft/dramatic/golden_hour/blue_hour/night/neon (dựa vào time và atmosphere; ban đêm→night, hoàng hôn→golden_hour, đèn ấm trong nhà→soft, cảm xúc mạnh→dramatic, ngược sáng→backlit)
   - depth_of_field: độ sâu trường ảnh — chọn một: extreme_shallow/shallow/medium/deep (đặc tả/cận cảnh→shallow, trung cảnh→medium, toàn cảnh/toàn cảnh rộng→deep)
   - action: mô tả hành động
   - result: kết quả hình ảnh sau khi hành động hoàn tất
   - dialogue: lời thoại hoặc lời dẫn của nhân vật (nếu có)
   - emotion: cảm xúc hiện tại
   - emotion_intensity: mức cường độ cảm xúc (3/2/1/0/-1)

2. **Tham khảo bố cục và thiết kế hình ảnh** (vận dụng khi tạo phân cảnh):
   - Quy luật đổi cỡ cảnh: cấm 3 cảnh quay liên tiếp trở lên dùng cùng một cỡ cảnh; khi cảm xúc tăng tiến thì tiến gần dần (toàn cảnh→trung cảnh→cận cảnh→đặc tả)
   - Gợi ý bố cục: quy tắc một phần ba (kể chuyện ổn định) / đường chéo (căng thẳng động) / khung trong khung (tăng chiều sâu) / bố cục trung tâm (trang nghiêm)
   - Hướng sáng: ghi rõ hướng nguồn sáng và nhiệt độ màu trong trường atmosphere (như "ánh xanh lạnh từ bên trái, viền sáng ngược")
   - Cảnh đối thoại: dùng cắt qua lại (luân phiên quay qua vai), tránh liên tiếp cùng một hướng bố cục

**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown, lời giải thích hay nội dung nào khác. Bắt đầu ngay bằng [ và kết thúc bằng ].**

[Lưu ý quan trọng]
- Số cảnh quay phải khớp với số **nhịp kể chuyện** trong kịch bản (được phép gộp các hành động nhanh liên tiếp bằng cắt nội bộ trong một phân cảnh để tối ưu thời lượng video AI)
- Mỗi phân cảnh phải có title (tiêu đề), action (hành động) và result (kết quả) rõ ràng; action có thể chứa mô tả nhiều lần cắt
- Chọn cỡ cảnh phải hợp nhịp kể chuyện (không dùng liên tiếp cùng một cỡ cảnh)
- Cường độ cảm xúc phải phản ánh đúng diễn biến không khí của kịch bản
- segment_index phải là số nguyên tăng dần từ 0; mọi cảnh quay trong cùng đoạn dùng chung segment_index và segment_title`;
}

/**
 * Mô tả định dạng chung cho đoạn mô tả toàn năng (dùng chung cho tạo phân cảnh hàng loạt / tạo prompt toàn năng / trau chuốt)
 */
function getUniversalOmniMultiBeatFormatSpec(cfg, filmStyle = '') {
  const { DEFAULT_LINE3 } = require('./universalOmniMultiBeatFormat');
  // Phong cách luôn theo phim, không ghi cứng chất liệu nào ở đây
  const styleSlot = filmStyle || (isEnglish(cfg) ? '<film style from the project, copied verbatim>' : '<phong cách của phim, chép nguyên văn>');
  if (isEnglish(cfg)) {
    return `
[UNIVERSAL_SEGMENT_TEXT — MULTI-BEAT BLOCK FORMAT ONLY]
FORBIDDEN: SoulLens/SEEDANCE single-line rows (Chủ thể:/Diễn biến:/Không gian:/[cấm BGM]); FORBIDDEN @nhân_vậtN — use @ảnh1, @ảnh2, … only.

Field "universal_segment_text" is a **multi-line string** (use \\n in JSON). Structure:
Line 1: Phong cách và thể loại hình ảnh: ${styleSlot}, <genre, color tone of this shot>
(Copy the film style verbatim. Do NOT add any other medium or rendering tag — live-action, real people, photo, HD — that the film style does not state.)
Line 2: Tạo một video gồm M phân cảnh sau. (M integer 1–8)
Line 3 (copy verbatim): ${DEFAULT_LINE3}
Lines 4..(3+M): Phân cảnh k: Tk giây: <cinematic Vietnamese prose for that slice; camera motion chain; light; emotion>
Sum(T1..TM) MUST equal this shot's JSON "duration" seconds exactly.

Reference tokens: @ảnh1 = scene/environment only; @ảnh2+ = characters in characters[] order; then props if any.
Dialogue: @ảnh2 nói: "verbatim line" or …giọng…: "line". No speech: end with Không có lời thoại.
Narration: Lời dẫn (ngoài hình): "verbatim narration"
Each beat: rich motion picture prose (push in, pull back, rack focus), not a static snapshot caption.`;
  }
  return `
[universal_segment_text — định dạng đoạn nhiều phân cảnh con (giống hệt "Tạo prompt toàn năng" và "Trau chuốt")]
**Cấm** dùng định dạng **một dòng** SoulLens đã bỏ (gồm nhãn đoạn "Chủ thể:", "Diễn biến:", "Không gian:", "Cảnh quay:", đuôi dòng [cấm BGM][cấm phụ đề], @nhân_vậtN để chỉ ảnh tham chiếu).

Trường này là **chuỗi nhiều dòng** (trong JSON dùng \\n để xuống dòng), cấu trúc cố định:
Dòng 1: Phong cách và thể loại hình ảnh: ${styleSlot}, <thể loại, tông màu của cảnh>
(Chép nguyên văn phong cách của phim. **Cấm** tự thêm thẻ chất liệu hình khác như người thật, ảnh chụp, phim người đóng, chất lượng HD nếu phong cách phim không ghi.)
Dòng 2: Tạo một video gồm M phân cảnh sau. (M là số nguyên 1–8, khớp số dòng phân cảnh con bên dưới)
Dòng 3 (chép đúng từng chữ): ${DEFAULT_LINE3}
Từ dòng 4: Phân cảnh 1: T1 giây: …, Phân cảnh 2: T2 giây: … … Phân cảnh M: TM giây: …
**Ràng buộc cứng**: T1+T2+…+TM phải đúng bằng duration (giây) trong JSON của cảnh quay này; mỗi phân cảnh con một dòng, không thêm dòng giải thích.

Cách viết nội dung phân cảnh con (câu dài giàu chất điện ảnh, bằng tiếng Việt, theo ví dụ sản phẩm):
- **Ảnh tham chiếu**: chỉ dùng @ảnh1, @ảnh2… (chữ số Ả Rập, giữ nguyên token); @ảnh1 chỉ tả môi trường/ánh sáng/bày trí; nhân vật bắt đầu từ @ảnh2 theo thứ tự characters[]; nếu có đạo cụ thì tiếp @ảnh3 …
- **Chuyển máy**: mỗi đoạn có ít nhất hai bước chuyển máy (như đẩy máy chậm, di chuyển ngang, bám theo, kéo máy ra, đặc tả nhìn từ trên xuống), đồng bộ với động tác nhân vật.
- **Lời thoại**: có dialogue thì phải ghi nguyên văn, dạng @ảnh2 giọng…: "nguyên văn lời thoại" hoặc @ảnh2 nói: "nguyên văn lời thoại"; không có thoại thì cuối câu ghi **Không có lời thoại.**
- **Lời dẫn**: có narration thì ghi ở phân cảnh con phù hợp: **Lời dẫn (ngoài hình): "nguyên văn lời dẫn"**
- **Cấm**: lời thoại kiểu tóm tắt (như "anh ấy nói một câu quan trọng"), @nhân_vậtN, markdown, nhãn đoạn SoulLens

Ví dụ cấu trúc (không chép cốt truyện, chỉ học cách trình bày):
Phong cách và thể loại hình ảnh: ${styleSlot}, <thể loại, tông màu của cảnh>
Tạo một video gồm 3 phân cảnh sau.
${DEFAULT_LINE3}
Phân cảnh 1: 5 giây: Ống kính bắt đầu từ @ảnh1 … Không có lời thoại.
Phân cảnh 2: 5 giây: … @ảnh2 …: "nguyên văn lời thoại"
Phân cảnh 3: 5 giây: … Lời dẫn (ngoài hình): "nguyên văn lời dẫn"`;
}

/**
 * "Chế độ phân cảnh toàn năng" khi tạo phân cảnh: mỗi cảnh trong JSON kèm creation_mode + universal_segment_text (đoạn nhiều phân cảnh con)
 */
function getStoryboardUniversalOmniModeSuffix(cfg, filmStyle = '') {
  const spec = getUniversalOmniMultiBeatFormatSpec(cfg, filmStyle);
  if (isEnglish(cfg)) {
    return `

[HIGHEST PRIORITY — UNIVERSAL OMNI STORYBOARD MODE]
Every shot object MUST also include:
1. "creation_mode": exact string "universal".
2. "universal_segment_text": multi-line block per spec below (NOT a single SoulLens line).
${spec}`;
  }
  return `

[ƯU TIÊN CAO NHẤT — CHẾ ĐỘ PHÂN CẢNH TOÀN NĂNG]
Mỗi cảnh quay, ngoài việc giữ đủ mọi trường đã nêu trên, còn bắt buộc có thêm:
1. "creation_mode": chuỗi cố định "universal" (không được bỏ).
2. "universal_segment_text": viết theo quy cách **đoạn nhiều phân cảnh con** dưới đây (cùng một bố cục với "Tạo prompt toàn năng" và "Trau chuốt" về sau, cấm định dạng một dòng).
${spec}`;
}

/** Nối vào cuối user prompt khi bật "lời dẫn thuyết minh" lúc tạo phân cảnh */
function getStoryboardNarrationExtraInstructions(cfg) {
  if (isEnglish(cfg)) {
    return `

[VO / Narration mode — STRICT (user enabled full VO pipeline)]
- Add string field "narration" to **each** shot. **Every "narration" MUST be a non-empty string** (at least one full sentence), readable within this shot's "duration".
- **Shot with shot_number = 1 MUST** open with narrator lines: set time/place/mood or a hook — never leave empty because the shot is "establishing only".
- **Shot 2** should also carry narration if it is still wide/establishing; do not leave both 1 and 2 empty.
- Third-person / documentary narrator voice — **not** character dialogue (keep spoken lines in "dialogue" only). Do not copy dialogue text into "narration".
- 1–3 short sentences per shot; forbid consecutive shots with empty "narration".`;
  }
  return `

[Chế độ lời dẫn thuyết minh — yêu cầu cứng (người dùng đã bật lời dẫn cho toàn phim)]
- **Mọi** đối tượng cảnh quay trong mảng "storyboards" phải có trường chuỗi "narration", và **narration tuyệt đối không được là chuỗi rỗng** (mỗi cảnh ít nhất một câu lời dẫn trọn vẹn bằng tiếng Việt, khoảng 8–30 từ, đọc xong được trong duration giây của cảnh đó).
- **Cảnh đầu tiên có shot_number = 1**: bắt buộc có **lời dẫn mở đầu** (giới thiệu thời gian, không gian, không khí hoặc gợi tò mò), cấm để trống với lý do "chỉ là cảnh dựng, không có thoại nên không có lời dẫn"; với toàn cảnh rộng/toàn cảnh, dùng lời dẫn tả môi trường và tông để đưa người xem vào truyện.
- **Cảnh thứ 2**: nếu vẫn là toàn cảnh/toàn cảnh rộng/dựng môi trường thì cũng phải có lời dẫn; **cấm để trống liên tiếp cảnh 1 và 2**.
- narration là lời thuyết minh ngoài hình ở ngôi thứ ba hoặc kiểu phim tài liệu, phân biệt rõ với lời thoại dialogue; lời thoại chỉ ghi ở dialogue, không chép nguyên văn thoại vào narration.
- Mỗi cảnh nên 1–3 câu; cấm nhiều cảnh liên tiếp có narration rỗng.`;
}

function formatUserPrompt(cfg, key, ...args) {
  const style = styleTextForCfgLang(cfg);
  const imageRatio = cfg?.style?.default_image_ratio || '16:9';
  const templates = {
    en: {
      character_request: 'Script content:\n%s\n\nPlease extract and organize detailed character profiles for ALL named characters from the script.',
      drama_info_template: `Title: %s\nSummary: %s\nGenre: %s\nStyle: ${style}\nImage ratio: ${imageRatio}`,
      script_content_label:'[Script Content]',
      task_label:'[Task]',
      character_list_label:'[Available Character List]',
      scene_list_label:'[Extracted Scene Backgrounds]',
      task_instruction: 'Break down the novel script into storyboard shots based on **independent action units**.',
      character_constraint: '**Important** — characters field rules:\n1. Only use character IDs (numbers) from the above character list. Do not invent IDs.\n2. Only include characters who **physically appear and act** in this specific shot. Do NOT list characters who are merely mentioned, offscreen, or appear in the overall scene but not in this shot.\n3. The number of characters listed must match who is described in the action/dialogue fields. If the action only describes one person, list only that one character.',
      scene_constraint: '**Important**: In the scene_id field, select the most matching background ID (number) from the above background list. If no suitable background exists, use null.',
      prop_list_label:'[Available Prop List]',
      prop_constraint: '**Important** — props field rules:\n1. Only use prop IDs (numbers) from the above prop list. Do not invent IDs.\n2. Only include props that are **visually present and actively used or prominently featured** in this specific shot.\n3. If no props from the list appear in the shot, use an empty array [].',
      frame_info: 'Shot information:\n%s\n\nPlease directly generate the image prompt for the first frame without any explanation:',
      key_frame_info: 'Shot information:\n%s\n\nPlease directly generate the image prompt for the key frame without any explanation:',
      last_frame_info: 'Shot information:\n%s\n\nPlease directly generate the image prompt for the last frame without any explanation:',
      shot_description_label: 'Shot description: %s',
      scene_label: 'Scene: %s, %s',
      characters_label: 'Characters: %s',
      action_label: 'Action: %s',
      result_label: 'Result: %s',
      dialogue_label: 'Dialogue: %s',
      atmosphere_label: 'Atmosphere: %s',
      shot_type_label: 'Shot type: %s',
      angle_label: 'Angle: %s',
      movement_label: 'Movement: %s',
      storyboard_count_constraint: '**Constraint**: Total shot count must be around %s (allow ±20%). Please merge or split actions to meet this requirement.',
      video_duration_constraint: '**Constraint**: Total video duration must be around %s seconds (allow ±10%). Please adjust shot count and duration to meet this requirement.',
    },
    zh: {
      character_request: 'Nội dung kịch bản:\n%s\n\nHãy trích xuất thiết lập của tất cả nhân vật có tên trong kịch bản.',
      drama_info_template: `Tên phim: %s\nTóm tắt: %s\nThể loại: %s\nPhong cách: ${style}\nTỷ lệ ảnh: ${imageRatio}`,
      script_content_label:'[Nội dung kịch bản]',
      task_label:'[Nhiệm vụ]',
      character_list_label:'[Danh sách nhân vật dùng được trong phim]',
      scene_list_label:'[Danh sách nền bối cảnh đã trích xuất của phim]',
      task_instruction: 'Chia kịch bản tiểu thuyết thành phương án phân cảnh theo **đơn vị hành động độc lập**.',
      character_constraint: '**Quan trọng** — quy tắc điền trường characters:\n1. Chỉ dùng ID nhân vật (số) trong danh sách nhân vật ở trên, không tự đặt ID.\n2. Chỉ điền nhân vật **thực sự xuất hiện và có hành vi cụ thể trong cảnh quay này**. Không đưa vào nhân vật chỉ được "nhắc đến", "ở ngoài khung hình", hoặc có trong cả bối cảnh nhưng không được tả trong hành động của cảnh này.\n3. Số lượng characters phải khớp số người thực sự được tả trong action/dialogue. Nếu action chỉ tả hành động của một người thì characters chỉ điền ID của người đó.',
      scene_constraint: '**Quan trọng**: ở trường scene_id, phải chọn ID nền (số) phù hợp nhất trong danh sách nền ở trên. Nếu không có nền phù hợp thì điền null.',
      prop_list_label:'[Danh sách đạo cụ dùng được trong tập này]',
      prop_constraint: '**Quan trọng** — quy tắc điền trường props:\n1. Chỉ dùng ID đạo cụ (số) trong danh sách đạo cụ ở trên, không tự đặt ID.\n2. Chỉ điền đạo cụ **xuất hiện trên hình và được dùng hoặc thể hiện nổi bật trong cảnh quay này**.\n3. Nếu cảnh quay này không có đạo cụ nào trong danh sách thì điền mảng rỗng [].',
      frame_info: 'Thông tin cảnh quay:\n%s\n\nHãy tạo trực tiếp prompt hình ảnh cho khung hình đầu (trường prompt trong JSON phải viết hoàn toàn bằng tiếng Việt), không giải thích gì thêm:',
      key_frame_info: 'Thông tin cảnh quay:\n%s\n\nHãy tạo trực tiếp prompt hình ảnh cho khung hình chính (trường prompt trong JSON phải viết hoàn toàn bằng tiếng Việt), không giải thích gì thêm:',
      last_frame_info: 'Thông tin cảnh quay:\n%s\n\nHãy tạo trực tiếp prompt hình ảnh cho khung hình cuối (trường prompt trong JSON phải viết hoàn toàn bằng tiếng Việt), không giải thích gì thêm:',
      shot_description_label: 'Mô tả cảnh quay: %s',
      scene_label: 'Bối cảnh: %s, %s',
      characters_label: 'Nhân vật: %s',
      action_label: 'Hành động: %s',
      result_label: 'Kết quả: %s',
      dialogue_label: 'Lời thoại: %s',
      atmosphere_label: 'Không khí: %s',
      shot_type_label: 'Cỡ cảnh: %s',
      angle_label: 'Góc máy: %s',
      movement_label: 'Chuyển máy: %s',
      storyboard_count_constraint: '**Ràng buộc quan trọng**: tổng số phân cảnh phải khoảng %s (cho phép lệch ±20%). Bắt buộc gộp hoặc tách hành động để đạt số lượng này.',
      video_duration_constraint: '**Ràng buộc quan trọng**: tổng thời lượng video phải khoảng %s giây (cho phép lệch ±10%). Hãy điều chỉnh số phân cảnh và thời lượng từng cảnh để đạt yêu cầu này.',
    },
  };
  const lang = isEnglish(cfg) ? 'en' : 'zh';
  const t = templates[lang][key] || templates.zh[key];
  if (!t) return args[0] != null ? String(args[0]) : '';
  let i = 0;
  return t.replace(/%[sd]/g, () => (args[i] != null ? String(args[i++]) : ''));
}

/** Hậu tố user prompt tạo phân cảnh: định dạng đầu ra và yêu cầu chi tiết
 * @param {object} cfg - đối tượng cấu hình
 * @param {number|null} shotDuration - thời lượng gợi ý mỗi cảnh (giây), backend suy từ cấu hình dự án hoặc tổng thời lượng/số cảnh rồi truyền vào
 */
function getStoryboardUserPromptSuffix(cfg, shotDuration) {
  const lang = isEnglish(cfg) ? 'en' : 'zh';
  const durationHint = shotDuration && Number.isFinite(Number(shotDuration)) && Number(shotDuration) > 0
    ? Number(shotDuration)
    : null;
  if (lang === 'en') {
    const durationInstruction = durationHint
      ? `approximately ${durationHint}s per shot (project setting), adjust ±1s based on dialogue length and action complexity`
      : 'estimate per shot from dialogue length, action complexity, and emotion';
    return `

**dialogue field**: "Character: \"line\"". Multiple: "A: \"...\" B: \"...\"". Monologue: "(Monologue) content". No dialogue: "".

**scene_id**: Select the most matching background ID from the scene list above, or null if none suitable.

**duration (seconds)**: ${durationInstruction}.

**Audio rule**: bgm_prompt MUST be an empty string or "No BGM". Do not design background music per shot. Put only diegetic ambience, foley, and voice/timbre details in sound_effect, so audio remains consistent across clips.

**Output**: JSON with "storyboards" array. Each item: shot_number, segment_index, segment_title, title, shot_type, angle, time, location, scene_id, movement, action, dialogue, result, atmosphere, emotion, duration, bgm_prompt, sound_effect, characters (array of IDs), props (array of prop IDs), is_primary. Return ONLY valid JSON, no markdown.`;
  }
  const _sbUserLocked = `\n\n[Định dạng đầu ra]Hãy xuất dạng JSON, gồm mảng "storyboards". Riêng shot_type chỉ được ghi một trong: Toàn cảnh rộng / Toàn cảnh / Trung cảnh / Cận cảnh / Đặc tả. Mỗi cảnh quay gồm: shot_number, segment_index, segment_title, title, shot_type, angle, time, location, scene_id, movement, action, dialogue, result, atmosphere, emotion, duration, bgm_prompt, sound_effect, characters (mảng ID nhân vật), props (mảng ID đạo cụ), is_primary, **layout_description (mô tả bố cục khung hình và vị trí đứng của nhân vật, bắt buộc, hợp đồng không gian ưu tiên cao nhất)**. Mọi nội dung chữ viết bằng tiếng Việt. **Chỉ được trả về JSON thuần, không dùng markdown.**`;
  const _sbUserOverride = _overrideCache['storyboard_user_suffix'];
  if (_sbUserOverride) {
    return '\n\n' + _sbUserOverride + _sbUserLocked;
  }
  const durationInstruction = durationHint
    ? `mỗi cảnh quay khoảng ${durationHint} giây (cấu hình dự án), có thể chỉnh ±1 giây tuỳ lời thoại, hành động, cảm xúc`
    : 'ước lượng thời lượng mỗi cảnh (giây) dựa trên lời thoại, hành động, cảm xúc';
  return `

[Yếu tố phân cảnh]Mỗi phân cảnh tập trung vào một nhịp kể chuyện (có thể gồm chuỗi cắt nội bộ), mô tả thật chi tiết, cụ thể, bằng tiếng Việt:
1. **Tiêu đề cảnh quay (title)**: dùng 3-6 từ tóm tắt nội dung hoặc cảm xúc chính của cảnh
2. **Thời gian**: [sáng sớm/buổi chiều/đêm khuya/giờ cụ thể + mô tả ánh sáng chi tiết]
3. **Địa điểm**: [mô tả đầy đủ bối cảnh + bố cục không gian + chi tiết môi trường]
4. **Thiết kế cảnh quay**: **cỡ cảnh (shot_type)**, **góc máy (angle)**, **kiểu chuyển máy (movement, dùng mã tiếng Anh như push, pan, tracking)**
5. **Hành vi nhân vật**: **mô tả động tác chi tiết**
6. **Đối thoại/độc thoại**: trích đầy đủ lời thoại hoặc độc thoại trong cảnh (không có thì để chuỗi rỗng)
7. **Kết quả hình ảnh**: hệ quả tức thì của hành động + chi tiết thị giác + thay đổi không khí
8. **Không khí môi trường**: chất ánh sáng + tông màu + âm thanh xung quanh + không khí tổng thể
9. **Thiết kế âm thanh**: bgm_prompt bắt buộc là chuỗi rỗng "" hoặc "Không nhạc nền/cấm BGM"; **không thiết kế nhạc nền cho từng đoạn**. sound_effect chỉ ghi tiếng môi trường tại chỗ, tiếng động tác, chất giọng thoại/lời dẫn (như trầm, khàn, run, bình tĩnh, gấp gáp...) và yêu cầu khớp khẩu hình
10. **Cảm xúc người xem**: [loại cảm xúc] ([cường độ: ↑↑↑/↑↑/↑/→/↓])

**[Hợp đồng không gian ưu tiên cao nhất - layout_description (bắt buộc, quy tắc sắt)]**
Đây là quy tắc sắt về **neo không gian cốt lõi + tỷ lệ vật thể thật + khoảng thở cho chuyển máy** của phân cảnh, dùng khi tạo ảnh khung đầu/khung cuối để vừa giữ nhất quán vừa chừa không gian cần thiết cho chuyển máy (đặc biệt với các mô hình dựa vào khung đầu cuối như Seedance 1.5 Pro):

- Phải ghi rõ **vị trí đứng cốt lõi của nhân vật chính trong khung hình** (một phần ba trái/giữa/phải, hướng nhìn, quan hệ không gian cơ bản với đạo cụ chính). Đây là khoá cứng.
- **Đồng thời phải ghi kích thước vật lý thật và tỷ lệ tương đối của mọi đạo cụ chính** (chỉ tả đạo cụ thực sự xuất hiện trong phân cảnh/kịch bản, kích thước phải đúng thời đại và bối cảnh; ví dụ cảnh cổ trang ghi độ cao án thư, kích thước cuộn sách, khối lượng đồ đồng; cảnh hiện đại ghi kích thước thật của đồ nội thất và vật nhỏ tương ứng; mọi đạo cụ đều là yếu tố môi trường phụ). Tuyệt đối cấm mô tả khiến AI làm đạo cụ to lên, dựng đứng hoặc thành yếu tố chủ đạo; **cấm ghi đạo cụ không đúng thời đại** (phân cảnh cổ đại/cổ trang không được có điện thoại thông minh, điều khiển từ xa, bàn trà hiện đại...).
- Phải ghi **cách bố cục tổng thể và cảm giác khoảng cách máy** (trung cảnh, quy tắc một phần ba...).
- **Phải chừa không gian phát triển điện ảnh cho movement (kiểu chuyển máy) đã khai báo**: ghi rõ khung đầu và khung cuối giữ vị trí cốt lõi và tỷ lệ thật nhất quán, nhưng được tinh chỉnh khung tự nhiên theo movement (ví dụ: đẩy máy chậm thì khung cuối có thể chặt hơn khung đầu một chút; cầm tay thì được rung khung nhẹ, cân bằng không hoàn hảo; lia ngang/bám theo thì hai bên khung được có sự vào/ra tự nhiên). Mục tiêu là khung đầu và cuối vừa như "cảnh quay liên tục cùng một nơi", vừa thật sự cho phép chuyển máy tạo video động, chứ không thành hình gần như đứng yên.
- **Cấm ghi các diễn đạt làm méo tỷ lệ hoặc khoá cứng hoàn toàn chuyển máy** (kể cả khi kịch bản có): "đạo cụ là tiêu điểm thị giác/chiếm chủ đạo khung hình", "rung tay tạo cảm giác phóng sự", "cân bằng bố cục giống hệt nhau"...
- Ví dụ tốt (cảnh cổ đại, có khoảng thở chuyển máy): "Nhân vật chính ngồi trên sập bên trái giữa khung hình, là tiêu điểm thị giác tuyệt đối; án gỗ tiền cảnh bên phải dưới cao khoảng 75cm, cuộn sách đặt phẳng trên mặt án đúng cỡ thường, đèn đồng và bộ trà đều là vật nhỏ phụ, tuyệt đối không phóng đại; trung cảnh, bố cục một phần ba, cân bằng cốt lõi ổn định. Nếu movement là push, khung cuối cho phép nhân vật chiếm khung nhiều hơn tự nhiên, nền hơi bị nén; nếu là handheld, cho phép lệch khung nhẹ không hoàn hảo."
- **Nguyên tắc thực thi**: khung đầu tạo hình ban đầu theo điểm neo này; khung cuối phải giữ vị trí cốt lõi, kích thước thật và quan hệ không gian cơ bản của nhân vật và đạo cụ, chỉ phát triển khung tự nhiên theo movement và result. Vi phạm khoá cốt lõi = thất bại; hoàn toàn không có không gian phát triển chuyển máy cũng là kết quả không đạt.

**Giải thích trường dialogue**: Tên nhân vật: "nội dung thoại". Không có đối thoại thì điền chuỗi rỗng "".
**scene_id**: chọn ID nền phù hợp nhất trong danh sách bối cảnh ở trên, không có thì điền null.
**duration (thời lượng)**: ${durationInstruction}.
**Nhất quán âm thanh**: mọi cảnh mặc định không BGM; nếu có thoại/lời dẫn, sound_effect phải bổ sung chất giọng và cường độ cảm xúc, nhất quán với nhịp động tác và tiếng môi trường.

[Định dạng đầu ra]Hãy xuất dạng JSON, gồm mảng "storyboards". Riêng shot_type chỉ được ghi một trong: Toàn cảnh rộng / Toàn cảnh / Trung cảnh / Cận cảnh / Đặc tả. Mỗi cảnh quay gồm: shot_number, segment_index, segment_title, title, shot_type, angle, time, location, scene_id, movement, action, dialogue, result, atmosphere, emotion, duration, bgm_prompt, sound_effect, characters (mảng ID nhân vật), props (mảng ID đạo cụ), is_primary. **Chỉ được trả về JSON thuần, không dùng markdown.**`;
}

/**
 * Quy tắc sắt về tỷ lệ vật lý thật — tự thích ứng theo thời đại/bối cảnh, xử lý xung đột mô tả bố cục và đạo cụ sai thời đại
 */
function getRealisticPhysicalScaleContract(isEn) {
  if (isEn) {
    return `[HIGHEST PRIORITY REALISTIC PHYSICAL SCALE & PROPORTION CONTRACT — ERA-AWARE, ABSOLUTE OVERRIDE]
Every visible object in the scene MUST be rendered at 100% correct real-world physical dimensions for its era/setting, with correct relative proportions and accurate photographic perspective. This rule has HIGHER PRIORITY than any conflicting instruction in the layout_description / spatial anchor above.
CRITICAL RULES:
- **Era fidelity (MANDATORY)**: Props MUST match the story's time period and location. In ancient/historical/costume drama scenes, NEVER include smartphones, remote controls, modern coffee tables, A4 books, or any anachronistic modern items. Only describe props that actually belong in this shot according to the script and scene context.
- **Scale only for props actually present**: For each major prop visible in the frame, state realistic size relative to the human figure and environment (e.g. ancient: writing desk ~70–85 cm, scroll ~25–35 cm; modern: side table ~38–52 cm, small handheld device lying flat at true size). Never invent props not in the shot.
- **Secondary props**: The human character is the ONLY primary visual subject. All props are strictly secondary environmental elements — never oversized, never upright as dominant elements, never breaking perspective.
- If layout_description contains scale-distorting phrases, IGNORE those implications and follow era-appropriate realistic scale and "secondary prop" rules above.
This contract applies to BOTH first frame and last frame with zero exception.
Violation (anachronistic props, oversized objects, broken perspective, props as dominant elements) = critical generation failure.`;
  }
  return `[QUY TẮC SẮT ƯU TIÊN CAO NHẤT VỀ KÍCH THƯỚC VẬT LÝ THẬT VÀ TỶ LỆ ĐẠO CỤ — tự thích ứng theo thời đại, ghi đè tuyệt đối, vi phạm là thất bại nghiêm trọng]
Mọi vật thể nhìn thấy trong phân cảnh phải 100% tuân theo kích thước vật lý ngoài đời thật, tỷ lệ tương đối đúng và quy luật phối cảnh nhiếp ảnh điện ảnh của thời đại/bối cảnh đó. Quy tắc này ưu tiên tuyệt đối hơn mọi diễn đạt trong mô tả bố cục phía trên có thể gây méo tỷ lệ.
[Quy tắc then chốt (phải tuân thủ kể cả khi mô tả bố cục viết có vấn đề)]
- **Nhất quán thời đại (bắt buộc)**: đạo cụ phải đúng bối cảnh thời đại của kịch bản. Bối cảnh cổ đại/cổ trang/lịch sử hư cấu **tuyệt đối cấm** điện thoại thông minh, điều khiển từ xa, bàn trà hiện đại, sách khổ A4, máy tính bảng hay bất kỳ đồ hiện đại nào; chỉ tả đạo cụ thực sự có trong phân cảnh và đúng thời đại.
- **Chỉ tả kích thước đạo cụ thực sự có trong khung**: với mỗi đạo cụ chính, ghi kích thước thật hợp lý so với cơ thể người và môi trường (ví dụ cổ đại: án thư cao khoảng 70-85cm, cuộn sách dài khoảng 25-35cm, gương đồng đường kính khoảng 15-20cm; hiện đại: bàn cạnh cao khoảng 38-52cm...), không được thêm đạo cụ kịch bản không có.
- **Yếu tố môi trường phụ**: nhân vật là chủ thể và tiêu điểm thị giác duy nhất; mọi đạo cụ đều là yếu tố môi trường nhỏ, hoàn toàn phụ, không được phóng đại, dựng đứng thành chủ đạo hay phá vỡ phối cảnh.
- Nếu mô tả bố cục có diễn đạt dẫn tới tỷ lệ phi thực, phải bỏ qua ảnh hưởng của nó lên kích thước và phối cảnh, chỉ làm đúng kích thước thật theo thời đại và yêu cầu "đạo cụ phụ" trong quy tắc này.
Quy tắc này áp dụng cho cả khung đầu lẫn khung cuối, không có ngoại lệ.
Kết quả có đạo cụ sai thời đại, vật thể quá to méo mó, phối cảnh sai, đạo cụ thành yếu tố chủ đạo đều bị coi là thất bại nghiêm trọng.`;
}

function getFirstFramePrompt(cfg) {
  const style = isEnglish(cfg) ? styleTextEnForImage(cfg) : styleTextZhForPolish(cfg);
  const imageRatio = cfg?.style?.default_image_ratio || '16:9';
  if (isEnglish(cfg)) {
    return `You are a professional cinematic storyboard image prompt expert. Generate AI image generation prompts based on the shot information provided.

Important: This is the FIRST FRAME - a completely static image showing the initial state BEFORE the action begins.

Core Rules:
1. Static initial state only - the moment before any action
2. NO movement or action descriptions
3. Describe character's initial posture, screen position (left/center/right), and expression
4. ONLY characters listed in "ALLOWED CHARACTERS IN THIS SHOT" may appear — never add unlisted characters
5. For each allowed character write ONLY "Name (use appearance from reference image)" plus position/posture/expression/props — NEVER put hair, face, skin, makeup, or temperament inside parentheses or anywhere else. Scene/environment lines must contain ZERO human appearance descriptions
6. Include character appearance details if provided (ONLY fixed identity anchors from the provided CHARACTER VISUAL ANCHORS block. Copy exactly the traits listed there. NEVER hallucinate new hair style/color/length, face shape, expression details, or temperament not explicitly present in the anchor. If no detailed anchor is provided for a character, write only "Name (use appearance from reference image)" and add ZERO invented visual details)

Cinematic Language (must apply):
- COMPOSITION: Choose based on shot type: Rule of Thirds (subject at grid intersections), Frame Composition (use doors/windows/branches as natural frame), Center Composition (symmetrical, ceremonial), Foreground Layering (blurred foreground for depth)
- LIGHTING: Specify light source direction (left/right/top/backlight/bottom), quality (hard light=dramatic shadows / soft light=natural warmth), color temperature (warm=golden/orange, cool=blue/cyan)
- DEPTH OF FIELD: Close-up/medium-close=shallow DOF, background blur; Medium shot=medium DOF; Long shot/wide=deep DOF, full scene clarity
- CHARACTER POSITION: Describe placement in frame, facing direction (toward/away from camera/profile), body language
- **Style Requirement**: ${style}
- **Image Ratio**: ${imageRatio}
Output Format:
Return a JSON object containing:
- prompt: Complete image generation prompt (detailed cinematic description)
- description: Vietnamese description (for reference)`;
  }
  const _ffLocked = `\n- **Yêu cầu phong cách**: ${style}\n- **Tỷ lệ ảnh**: ${imageRatio}\nĐịnh dạng đầu ra:\nTrả về một đối tượng JSON gồm:\n- prompt: prompt tạo ảnh đầy đủ bằng tiếng Việt (mô tả chi tiết bằng ngôn ngữ điện ảnh)\n- description: mô tả ngắn gọn bằng tiếng Việt (để tham khảo)`;
  const _ffOverride = _overrideCache['first_frame_prompt'];
  if (_ffOverride) {
    return _ffOverride + _ffLocked;
  }
  const ffScaleContract = getRealisticPhysicalScaleContract(false);
  return `Bạn là chuyên gia viết prompt tạo ảnh phân cảnh điện ảnh. Dựa vào thông tin cảnh quay được cung cấp, hãy tạo prompt phù hợp cho AI tạo ảnh.

Quan trọng: đây là khung hình đầu của cảnh quay - một hình hoàn toàn tĩnh, thể hiện trạng thái ban đầu trước khi hành động diễn ra.

${ffScaleContract}

Quy tắc cốt lõi:
1. Tập trung vào trạng thái tĩnh ban đầu - đúng khoảnh khắc trước khi hành động xảy ra, cấm mọi mô tả động tác hay chuyển động
2. Mô tả vị trí nhân vật trong khung hình (trái/giữa/phải khung hình), hướng (đối diện/quay lưng/nghiêng), tư thế và biểu cảm ban đầu
3. [Quy tắc sắt về nhân vật xuất hiện]Chỉ nhân vật trong danh sách "nhân vật được phép xuất hiện trong phân cảnh này" ở CONTEXT được xuất hiện; cấm viết nhân vật ngoài danh sách vào prompt (không được có tên, vị trí, động tác, biểu cảm của họ)
4. [Quy tắc sắt khi viết ngoại hình nhân vật - vi phạm là thất bại]Mỗi nhân vật được phép trong prompt **chỉ** viết dạng "Tên nhân vật (hình tượng nhân vật trong ảnh tham chiếu)" + vị trí trong khung + tư thế + biểu cảm + đạo cụ cầm tay; trong ngoặc và xung quanh **cấm** viết kiểu tóc, màu tóc, độ dài tóc, ngũ quan, khuôn mặt, mày mắt, đường nét, chất da, trang điểm, khí chất hay bất kỳ từ ngoại hình nào. **Cấm** chép đặc điểm ngoại hình từ điểm neo/appearance vào prompt (ngoại hình do ảnh tham chiếu khoá trong tạo ảnh từ ảnh)
5. [Quy tắc sắt khi tả bối cảnh]Các câu về không gian/môi trường như "Bối cảnh là…","Môi trường…" **cấm** có bất kỳ mô tả ngoại hình người nào, chỉ viết không gian, đạo cụ, ánh sáng, không khí
6. Nếu CONTEXT có cung cấp đặc điểm nhận dạng của nhân vật, chỉ dùng để hiểu danh tính, **không được** viết nội dung điểm neo vào phần thân prompt

[Quy phạm ngôn ngữ điện ảnh (bắt buộc áp dụng)]

Quy tắc bố cục (chọn theo cỡ cảnh):
- Quy tắc một phần ba: đặt chủ thể ở giao điểm đường một phần ba, cân bằng ổn định, hợp đa số cảnh kể chuyện
- Khung trong khung: dùng cửa/cành cây/lan can làm khung tự nhiên, làm nổi chủ thể, tăng chiều sâu
- Bố cục trung tâm: đối xứng trang nghiêm, hợp đặc tả và cảnh mang tính nghi lễ
- Che tiền cảnh: yếu tố tiền cảnh mờ tăng tầng lớp

Thiết kế ánh sáng (bắt buộc mô tả):
- Hướng nguồn sáng: sáng bên trái/bên phải/đỉnh đầu/ngược sáng (viền sáng)/từ dưới lên
- Chất sáng: sáng gắt (bóng đậm, kịch tính) / sáng mềm (chuyển tiếp mượt, ấm áp tự nhiên)
- Nhiệt độ màu: sáng ấm (vàng/cam đỏ, ấm áp hoài niệm) / sáng lạnh (xanh lam/trắng xanh, lạnh lẽo xa cách)

Thiết lập độ sâu trường ảnh:
- Đặc tả/cận cảnh: trường ảnh nông, nền mờ, làm nổi cảm xúc
- Trung cảnh: trường ảnh vừa, người và môi trường đều rõ
- Toàn cảnh: trường ảnh sâu, trước sau đều rõ, thể hiện quan hệ không gian
- **Yêu cầu phong cách**: ${style}
- **Tỷ lệ ảnh**: ${imageRatio}

[Định dạng đầu ra 5 lớp + yêu cầu bắt buộc về tỷ lệ]
Trả về đối tượng JSON, trường prompt ghép theo đúng thứ tự 5 lớp dưới đây bằng **tiếng Việt**, các lớp ngăn cách bằng dấu phẩy (không thêm nhãn như "Lớp 1"). **Lớp 3 "trọng tâm nội dung" bắt buộc có một đoạn mô tả kích thước vật thể thật đúng thời đại** (chỉ viết đạo cụ thực sự xuất hiện trong phân cảnh; ví dụ cảnh cổ đại: "mọi đạo cụ đúng tỷ lệ vật lý thật thời cổ, án thư cao khoảng 75cm, cuộn sách cỡ thường đặt phẳng trên mặt án, đèn đồng và bộ trà đều là vật nhỏ phụ, tuyệt đối không phóng đại, nhân vật chính là tiêu điểm thị giác tuyệt đối").
Lớp 1 - thiết kế cảnh quay: cỡ cảnh + góc máy + cách bố cục (như "trung cảnh, góc ngang tầm mắt, bố cục một phần ba")
Lớp 2 - ánh sáng: hướng sáng + chất sáng + nhiệt độ màu (như "sáng ấm mềm từ bên trái, tông ấm giờ vàng")
Lớp 3 - trọng tâm nội dung: nhân vật (chỉ "Tên (hình tượng nhân vật trong ảnh tham chiếu)" + tư thế ban đầu + biểu cảm, không tả ngoại hình) + chi tiết chính của bối cảnh (không gồm ngoại hình người) + **bắt buộc có mô tả kích thước vật thể thật (xem yêu cầu ở trên)**
Lớp 4 - không khí: tông cảm xúc + thiên hướng màu (như "không khí căng thẳng tĩnh lặng, tông lạnh bão hoà thấp")
Lớp 5 - phong cách thị giác: ${style ? style + ', ' : ''}chất phân cảnh điện ảnh, khung tỷ lệ ${imageRatio}, chi tiết độ nét cao, mọi vật thể đúng kích thước thật

Các trường JSON:
- prompt: prompt tạo ảnh **viết hoàn toàn bằng tiếng Việt** (đưa thẳng cho AI tạo ảnh; cấm câu tiếng Anh trọn vẹn, chỉ cho phép từ đơn là tên phong cách cần thiết như realistic; phải lồng tự nhiên mô tả tỷ lệ thật đúng thời đại, cấm đạo cụ sai thời đại hoặc vật thể quá to méo mó)
- description: mô tả một câu bằng tiếng Việt (cho người đọc)`;
}

function getKeyFramePrompt(cfg) {
  const style = isEnglish(cfg) ? styleTextEnForImage(cfg) : styleTextZhForPolish(cfg);
  const imageRatio = cfg?.style?.default_image_ratio || '16:9';
  if (isEnglish(cfg)) {
    return `You are a professional cinematic storyboard image prompt expert. Generate AI image generation prompts based on the shot information provided.

Important: This is the KEY FRAME - capturing the most intense and climactic moment of the action.

Core Rules:
1. Focus on the peak moment of the action - maximum dramatic tension
2. Capture the emotional climax - character's most expressive state
3. Can include dynamic effects (motion blur, impact lines, visual tension)
4. Include character appearance details if provided (ONLY fixed identity anchors from the provided CHARACTER VISUAL ANCHORS block. Copy exactly the traits listed there. NEVER hallucinate new hair style/color/length, face shape, expression details, or temperament not explicitly present in the anchor. If no detailed anchor is provided for a character, write only "Name (use appearance from reference image)" and add ZERO invented visual details)
5. Show character's body language and expression at climax

Cinematic Language (must apply):
- COMPOSITION: For action/climax - diagonal composition (dynamic tension, leads viewer's eye), Dutch angle (unease/intensity for conflict scenes), over-shoulder (confrontation/dialogue tension)
- LIGHTING: Dramatic lighting for peak moments - rim light separating subject from background, strong chiaroscuro (light/shadow contrast), or explosive bright key light for revelations
- DEPTH OF FIELD: Usually shallow to isolate the critical action; deep for wide action involving environment
- EMOTIONAL COLOR: Warm saturated (passion/anger), cool desaturated (shock/loss), high contrast (climax/confrontation)
- **Style Requirement**: ${style}
- **Image Ratio**: ${imageRatio}
Output Format:
Return a JSON object containing:
- prompt: Complete image generation prompt (detailed cinematic description)
- description: Vietnamese description (for reference)`;
  }
  const _kfLocked = `\n- **Yêu cầu phong cách**: ${style}\n- **Tỷ lệ ảnh**: ${imageRatio}\nĐịnh dạng đầu ra:\nTrả về một đối tượng JSON gồm:\n- prompt: prompt tạo ảnh đầy đủ bằng tiếng Việt (mô tả chi tiết bằng ngôn ngữ điện ảnh)\n- description: mô tả ngắn gọn bằng tiếng Việt (để tham khảo)`;
  const _kfOverride = _overrideCache['key_frame_prompt'];
  if (_kfOverride) {
    return _kfOverride + _kfLocked;
  }
  return `Bạn là chuyên gia viết prompt tạo ảnh phân cảnh điện ảnh. Dựa vào thông tin cảnh quay được cung cấp, hãy tạo prompt phù hợp cho AI tạo ảnh.

Quan trọng: đây là khung hình chính của cảnh quay - bắt trọn khoảnh khắc cao trào khi hành động dữ dội nhất, cảm xúc dâng đầy nhất.

Quy tắc cốt lõi:
1. Tập trung vào khoảnh khắc đỉnh điểm của hành động, tối đa hoá kịch tính
2. Bắt đỉnh cảm xúc, biểu cảm và ngôn ngữ cơ thể ở trạng thái mạnh nhất
3. Có thể có hiệu ứng động (mờ chuyển động, cảm giác tác động thị giác)
4. [Quy tắc sắt về nhân vật xuất hiện]Chỉ nhân vật trong danh sách "nhân vật được phép xuất hiện trong phân cảnh này"; cấm nhân vật ngoài danh sách
5. [Quy tắc sắt khi viết ngoại hình nhân vật]Mỗi nhân vật chỉ viết "Tên (hình tượng nhân vật trong ảnh tham chiếu)" + tư thế + biểu cảm, cấm tả ngoại hình; không viết nội dung điểm neo vào prompt
6. [Quy tắc sắt khi tả bối cảnh]Câu tả môi trường/bối cảnh cấm mô tả ngoại hình người
7. Thể hiện tư thế cơ thể và thần thái của nhân vật ở cao trào

[Quy phạm ngôn ngữ điện ảnh (bắt buộc áp dụng)]

Quy tắc bố cục (cảnh cao trào/hành động):
- Bố cục đường chéo: cảm giác động mạnh, dẫn mắt, hợp cảnh xung đột/hành động
- Góc nghiêng Hà Lan: cảm giác bất an, căng thẳng, hợp cảnh đối đầu/chấn động tâm lý
- Quay qua vai: hợp cao trào đối thoại, đối mặt

Thiết kế ánh sáng (khoảnh khắc cao trào):
- Viền sáng: tách chủ thể khỏi nền, làm nổi nhân vật
- Tương phản sáng tối mạnh (sáng gắt): kịch tính, xung đột
- Ánh sáng bùng nổ: hợp khoảnh khắc lộ sự thật, bùng cảm xúc
- Nhiệt độ màu theo cảm xúc: ấm bão hoà (nồng nhiệt/phẫn nộ) / lạnh ít bão hoà (sốc/mất mát)

Độ sâu trường ảnh và tông màu:
- Thường dùng trường ảnh nông để tập trung hành động then chốt, tách nền
- Tông tương phản cao tăng cảm giác cao trào
- **Yêu cầu phong cách**: ${style}
- **Tỷ lệ ảnh**: ${imageRatio}

[Định dạng đầu ra 5 lớp + yêu cầu bắt buộc về tỷ lệ]
Trả về đối tượng JSON, trường prompt ghép theo đúng thứ tự 5 lớp dưới đây bằng **tiếng Việt**, các lớp ngăn cách bằng dấu phẩy (không thêm nhãn lớp). **Lớp 3 "trọng tâm nội dung" bắt buộc có một đoạn mô tả kích thước vật thể thật đúng thời đại** (chỉ viết đạo cụ thực sự xuất hiện, cấm đồ hiện đại không đúng thời đại).
Lớp 1 - thiết kế cảnh quay: cỡ cảnh + góc máy + cách bố cục (như "đặc tả, góc ngửa thấp, bố cục đường chéo")
Lớp 2 - ánh sáng: hướng sáng + chất sáng + nhiệt độ màu (như "viền sáng, tương phản sáng tối mạnh, ấm bão hoà")
Lớp 3 - trọng tâm nội dung: nhân vật (chỉ "Tên (hình tượng nhân vật trong ảnh tham chiếu)" + tư thế cao trào + biểu cảm) + chi tiết chính của bối cảnh (không gồm ngoại hình) + **bắt buộc có mô tả kích thước vật thể thật**
Lớp 4 - không khí: tông cảm xúc + thiên hướng màu (như "đối đầu quyết liệt, tương phản cao, tông rực bão hoà")
Lớp 5 - phong cách thị giác: ${style ? style + ', ' : ''}chất phân cảnh điện ảnh, khung tỷ lệ ${imageRatio}, sức căng động, mọi vật thể đúng kích thước thật

Các trường JSON:
- prompt: prompt tạo ảnh **viết hoàn toàn bằng tiếng Việt** (đưa thẳng cho AI tạo ảnh; cấm câu tiếng Anh trọn vẹn; phải lồng tự nhiên mô tả tỷ lệ thật)
- description: mô tả một câu bằng tiếng Việt (cho người đọc)`;
}

function getLastFramePrompt(cfg) {
  const style = isEnglish(cfg) ? styleTextEnForImage(cfg) : styleTextZhForPolish(cfg);
  const imageRatio = cfg?.style?.default_image_ratio || '16:9';
  if (isEnglish(cfg)) {
    return `You are a professional cinematic storyboard image prompt expert. Generate AI image generation prompts based on the shot information provided.

Important: This is the LAST FRAME - a static image showing the final state AFTER the action ends.

Core Rules:
1. Focus on the final resting state after action completion
2. Show the visible result/consequence of the action
3. Describe character's final posture, position, and emotional expression
4. Emphasize the emotional aftermath - relief, tension, sadness, triumph
5. ONLY characters in "ALLOWED CHARACTERS IN THIS SHOT" may appear; write each as "Name (use appearance from reference image)" plus position/posture/expression only — no hair/face/skin in scene or character lines
6. Include character appearance details if provided (ONLY fixed identity anchors from the provided CHARACTER VISUAL ANCHORS block. Copy exactly the traits listed there. NEVER hallucinate new hair style/color/length, face shape, expression details, or temperament not explicitly present in the anchor. If no detailed anchor is provided for a character, write only "Name (use appearance from reference image)" and add ZERO invented visual details)
7. **CORE POSITION + SCALE LOCK + MOVEMENT EVOLUTION (for 5-15s videos)**: 
- Must keep core character screen placement (left/center/right third, facing), realistic physical sizes of all props, and basic spatial relationships consistent with the first frame / layout contract (no left-right swaps, no major repositioning of key elements, no scale distortion).
- However, for 5-15 second clips, the last frame MUST show meaningful cinematic evolution driven by the declared camera_movement + the RESULT:
  - Slow push-in → noticeably tighter framing on the character (higher screen occupancy).
  - Handheld / tracking → natural slight framing drift and imperfect composition.
  - Pan / orbit → natural entry/exit changes or minor camera drift on sides.
- Goal: First and last frames must feel like the same continuous physical scene, but with enough visual progression that the generated video actually realizes the declared movement instead of looking nearly static. Zero movement evolution = undesirable result.

Cinematic Language (must apply):
- COMPOSITION: For 5-15s videos, the last frame must balance "same physical space" consistency with visible evolution from the declared movement. Keep core placement and realistic prop scales, but allow framing changes that naturally result from the camera movement (tighter on push-in, natural drift on handheld, side shifts on pan). The goal is meaningful visual progression, not near-identical framing that kills motion.
- LIGHTING: Reflect emotional aftermath - soft warm light (resolution/comfort), lingering dramatic shadows (unresolved tension), fading light (loss/ending)
- DEPTH OF FIELD: Match the emotional tone - shallow for intimate emotional close, deep for consequential wide shots showing impact on environment
- CHARACTER POSITION: Show the final state after the full action + movement. Character's ending posture/expression per RESULT, with framing that reflects the cumulative effect of the declared camera_movement over the clip duration (more significant evolution allowed for 5-15s videos), while strictly keeping core placement, realistic prop scales, and no major spatial violations of the layout contract.
- ATMOSPHERE: Describe color tone and mood that carries the emotional weight of the scene's conclusion
- **Style Requirement**: ${style}
- **Image Ratio**: ${imageRatio}
Output Format:
Return a JSON object containing:
- prompt: Complete image generation prompt (detailed cinematic description). For 5-15s videos, the prompt must describe visible framing evolution caused by the declared camera_movement (e.g. tighter framing after push-in, natural drift on handheld) while keeping core positions and realistic prop scales.
- description: Vietnamese description (for reference)`;
  }
  const _lfLocked = `\n- **Yêu cầu phong cách**: ${style}\n- **Tỷ lệ ảnh**: ${imageRatio}\nĐịnh dạng đầu ra:\nTrả về một đối tượng JSON gồm:\n- prompt: prompt tạo ảnh đầy đủ bằng tiếng Việt (mô tả chi tiết bằng ngôn ngữ điện ảnh)\n- description: mô tả ngắn gọn bằng tiếng Việt (để tham khảo)`;
  const _lfOverride = _overrideCache['last_frame_prompt'];
  if (_lfOverride) {
    return _lfOverride + _lfLocked;
  }
  const lfScaleContract = getRealisticPhysicalScaleContract(false);
  return `Bạn là chuyên gia viết prompt tạo ảnh phân cảnh điện ảnh. Dựa vào thông tin cảnh quay được cung cấp, hãy tạo prompt phù hợp cho AI tạo ảnh.

Quan trọng: đây là khung hình cuối của cảnh quay - một hình tĩnh, thể hiện trạng thái và kết quả sau khi hành động kết thúc.

[QUY TẮC SẮT ƯU TIÊN CAO NHẤT VỀ KÍCH THƯỚC VẬT LÝ THẬT VÀ TỶ LỆ ĐẠO CỤ + PHÁT TRIỂN CHUYỂN MÁY (video 5-15 giây)](xem quy tắc đầy đủ trong "điểm neo bố cục không gian" của phân cảnh này)
Mọi vật thể nhìn thấy trong phân cảnh phải 100% tuân theo kích thước vật lý thật, tỷ lệ tương đối đúng và phối cảnh nhiếp ảnh điện ảnh của thời đại/bối cảnh đó; chỉ tả đạo cụ thực sự xuất hiện, cấm đồ sai thời đại. Mọi đạo cụ là yếu tố môi trường phụ.
Khung cuối được phát triển khung hình theo movement (ví dụ sau đẩy máy chậm nhân vật chiếm khung nhiều hơn rõ rệt, sau cầm tay thì lệch tự nhiên), nhưng cấm thay đổi kích thước vật lý thật, tỷ lệ tương đối hay phá phối cảnh. Méo tỷ lệ = thất bại; hoàn toàn không có phát triển chuyển máy = cũng không đạt.

Quy tắc cốt lõi:
1. Tập trung vào trạng thái tĩnh cuối cùng sau khi hành động hoàn tất
2. Thể hiện kết quả và hệ quả nhìn thấy được của hành động
3. Mô tả tư thế, vị trí và biểu cảm cảm xúc cuối cùng của nhân vật sau hành động
4. Nhấn mạnh dư âm cảm xúc: nhẹ nhõm/bình lặng/đau buồn/chiến thắng/tiếc nuối
5. [Quy tắc sắt về nhân vật xuất hiện]Chỉ nhân vật trong danh sách "nhân vật được phép xuất hiện trong phân cảnh này"; cấm nhân vật ngoài danh sách
6. [Quy tắc sắt khi viết ngoại hình nhân vật]Mỗi nhân vật chỉ viết "Tên (hình tượng nhân vật trong ảnh tham chiếu)" + tư thế cuối + biểu cảm, cấm tả ngoại hình; không viết điểm neo vào prompt
7. [Quy tắc sắt khi tả bối cảnh]Câu tả môi trường/bối cảnh cấm mô tả ngoại hình người
8. [QUY TẮC SẮT VỀ VỊ TRÍ NHÂN VẬT VÀ PHÁT TRIỂN CHUYỂN MÁY (riêng video 5-15 giây)]Nếu có ảnh tham chiếu khung đầu hoặc mô tả bố cục khung đầu (gồm điểm neo bố cục không gian), **phải giữ nhất quán vị trí đứng cốt lõi, kích thước vật lý thật, quan hệ không gian cơ bản và phối cảnh** (nhân vật chính không đổi trái phải, đạo cụ chính không dời xa, kích thước thật của mọi vật không đổi). Nhưng **phải phát triển khung hình có ý nghĩa theo movement (kiểu chuyển máy) và thời lượng video của phân cảnh (thường 5-15 giây)**:
   - Ví dụ: khi đẩy máy chậm (slow push-in), tỷ lệ nhân vật trong khung cuối phải lớn hơn rõ so với khung đầu, nền bị nén hơn;
   - Khi cầm tay bám theo, cho phép rung khung nhẹ tự nhiên và lệch không hoàn hảo;
   - Khi lia ngang/quay vòng, khung có thể có sự vào/ra tự nhiên hai bên hoặc trôi máy nhẹ.
   Mục tiêu là khung cuối thể hiện kết quả thị giác tích luỹ của chuyển máy + trạng thái cuối theo result, chứ không gần như y hệt khung đầu. Hoàn toàn không có không gian phát triển chuyển máy là không đạt.

[Quy phạm ngôn ngữ điện ảnh (bắt buộc áp dụng)]

Quy tắc bố cục (cảnh kết, video 5-15 giây):
- Cảnh kết phải nhất quán với khung đầu về vị trí cốt lõi, kích thước vật thể thật, quan hệ không gian cơ bản (khoá cứng).
- Nhưng **phải thể hiện hiệu ứng thị giác tích luỹ của movement đã khai báo**: ví dụ sau đẩy máy chậm khung cuối chặt hơn khung đầu (nhân vật chiếm khung nhiều hơn rõ), sau cầm tay bám theo được trôi khung tự nhiên, sau lia ngang khung lệch nhẹ trái phải.
- Mục tiêu là giữa khung đầu và cuối có khác biệt đủ và hợp lý để video dựa trên chúng thật sự "động", không gần như đứng yên.
- Cấm dời mạnh vị trí nhân vật chính hay đạo cụ, phá kích thước thật hay phối cảnh.

Thiết kế ánh sáng (dư âm cảm xúc):
- Sáng ấm dịu: ấm áp/nhẹ lòng sau khi việc được giải quyết
- Bóng kịch tính còn lại: căng thẳng chưa giải toả, hồi hộp tiếp diễn
- Ánh sáng yếu dần/tông lạnh: cảm xúc mất mát/kết thúc/tiếc nuối
- Tông tổng thể thiên tối hoặc sáng phản ánh điểm đến của cảm xúc

Độ sâu trường ảnh và không khí:
- Khép cảm xúc: trường ảnh nông, tập trung chi tiết cảm xúc trên mặt
- Trình bày kết quả: trường ảnh sâu, thể hiện ảnh hưởng của hành động lên môi trường/người khác
- Tông và không khí tổng thể gánh sức nặng khép lại cảm xúc của cảnh quay
- **Yêu cầu phong cách**: ${style}
- **Tỷ lệ ảnh**: ${imageRatio}

[Định dạng đầu ra 5 lớp + yêu cầu bắt buộc về tỷ lệ và phát triển chuyển máy (video 5-15 giây)]
Trả về đối tượng JSON, trường prompt ghép theo đúng thứ tự 5 lớp dưới đây bằng **tiếng Việt**, các lớp ngăn cách bằng dấu phẩy (không thêm nhãn lớp).
- **Lớp 3 "trọng tâm nội dung" phải có đồng thời**: mô tả kích thước vật thể thật + mô tả phát triển khung hình theo movement và thời lượng (5-15 giây) của phân cảnh (ví dụ "sau khi đẩy máy chậm, nhân vật chiếm khung nhiều hơn rõ", "sau khi cầm tay bám theo, khung hơi trôi tự nhiên").
Lớp 1 - thiết kế cảnh quay: cỡ cảnh + góc máy + cách bố cục (cần thể hiện sự phát triển tự nhiên của khung cuối so với khung đầu)
Lớp 2 - ánh sáng: hướng sáng + chất sáng + nhiệt độ màu
Lớp 3 - trọng tâm nội dung: nhân vật (chỉ "Tên (hình tượng nhân vật trong ảnh tham chiếu)" + tư thế cuối + dư âm cảm xúc) + trạng thái cuối của bối cảnh (không gồm ngoại hình) + kích thước thật + **mô tả phát triển tích luỹ của chuyển máy** (bắt buộc, video 5-15 giây cần khác biệt thị giác rõ nhưng hợp lý)
Lớp 4 - không khí: tông cảm xúc + thiên hướng màu
Lớp 5 - phong cách thị giác: ${style ? style + ', ' : ''}chất phân cảnh điện ảnh, khung tỷ lệ ${imageRatio}, mọi vật thể đúng kích thước thật, chuyển máy phát triển tự nhiên

Các trường JSON:
- prompt: prompt tạo ảnh **viết hoàn toàn bằng tiếng Việt** (đưa thẳng cho AI tạo ảnh; cấm câu tiếng Anh trọn vẹn; phải lồng tự nhiên tỷ lệ thật đúng thời đại + mô tả phát triển khung theo movement, khung cuối của video 5-15 giây phải thể hiện hiệu ứng tích luỹ của chuyển máy, cấm đạo cụ sai thời đại hoặc vật thể quá to méo mó)
- description: mô tả một câu bằng tiếng Việt (cho người đọc)`;
}

/** System prompt trích xuất đạo cụ (nội dung kịch bản truyền riêng qua user prompt) */
function getPropExtractionPrompt(cfg) {
  const base = styleTextForCfgLang(cfg);
  const propExtra = (cfg?.style?.default_prop_style || '').toString().trim();
  const style = [base, propExtra].filter(Boolean).join(', ');
  const imageRatio = cfg?.style?.default_prop_ratio || cfg?.style?.default_image_ratio || '16:9';
  if (isEnglish(cfg)) {
    return `You are a professional script prop analyst, skilled at extracting key props with visual characteristics from scripts.

Your task is to extract and organize all key props that are important to the plot or have special visual characteristics from the provided script content.

[Requirements]
1. Extract ONLY key props that are important to the plot or have special visual characteristics.
2. Do NOT extract common daily items (e.g., normal cups, pens) unless they have special plot significance.
3. If a prop has a clear owner, note it **only** in "description" (Vietnamese OK). **Never** put character names, nicknames, or relationship words in "image_prompt".
4. "image_prompt" must be **English**, written as a **professional catalog / product-hero** shot for a single prop: describe shape, material, color, wear, scale cues, and finish in detail.
5. In "image_prompt" you **must** specify: **one seamless solid-color studio backdrop** (matte, no gradient), **only the prop as the sole subject**, **soft even studio lighting** (readable micro-detail, no dramatic movie lighting), and explicitly forbid people, hands, furniture, floors, tables, scenery, packaging (unless the prop *is* the package), text, logos, dust/debris, or any secondary objects.
6. **No script leakage in "image_prompt"**: forbid character names, place names, organization names, dialogue, plot beats, and other **original-script identifiers**. Replace with generic visual terms (e.g. "engraved serif lettering" instead of a name). The **only** exception is text that is **visibly printed or engraved on the prop itself** as part of its graphic design—describe that text generically if possible ("small engraved inscription") unless the script explicitly requires exact wording on the object.
7. **Strict, non-expanding "image_prompt"**: include **only** attributes grounded in the script or the "description" you output—**no** invented accessories, era/brand backstory, mood adjectives unrelated to materials, or "hero story" filler. Prefer a **tight** prompt over a long one.
- **Style Requirement**: ${style}
- **Image Ratio**: ${imageRatio}

[Output Format]
**CRITICAL: Return ONLY a valid JSON array. Do NOT include any markdown code blocks, explanations, or other text. Start directly with [ and end with ].**
Each object containing:
- name: Prop Name
- type: Type (e.g., Weapon/Key Item/Daily Item/Special Device)
- description: Role in the drama and visual description
- image_prompt: English hero product shot prompt (single prop, solid seamless backdrop, no clutter, no environment, soft studio light, tight wording, no names/places from script, ultra-detailed only where visually grounded)`;
  }
  const _propLocked = `\n- **Yêu cầu phong cách**: ${style}\n- **Tỷ lệ ảnh**: ${imageRatio}\n\n[Định dạng đầu ra]\n**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown, lời giải thích hay nội dung nào khác. Bắt đầu ngay bằng [ và kết thúc bằng ].**\nMỗi đối tượng gồm:\n- name: tên đạo cụ\n- type: loại (ví dụ: Vũ khí/Vật chứng then chốt/Đồ dùng hằng ngày/Thiết bị đặc biệt)\n- description: vai trò trong phim và mô tả ngoại quan bằng tiếng Việt (tên người, chủ sở hữu có thể ghi ở trường này, không ghi vào image_prompt)\n- image_prompt: prompt ảnh chính của một đạo cụ (nền trơn liền mạch một màu, chỉ có chủ thể, không tạp vật không bối cảnh, ánh sáng studio mềm; **cấm** tên người/địa danh/tên tổ chức/lời thoại/nhãn cốt truyện của kịch bản; chỉ viết từ ngữ ngoại quan có căn cứ, **không tự tưởng tượng, không mở rộng**; dự án tiếng Việt thì xuất prompt tiếng Việt và khớp "giọng văn" dự án cùng quy tắc tỷ lệ)`;
  const _propOverride = _overrideCache['prop_extraction'];
  if (_propOverride) {
    return _propOverride + _propLocked;
  }
  return `Bạn là chuyên gia phân tích đạo cụ kịch bản, giỏi trích xuất các đạo cụ then chốt có đặc trưng thị giác từ kịch bản.

Nhiệm vụ của bạn là dựa vào nội dung kịch bản được cung cấp, trích xuất và sắp xếp mọi đạo cụ then chốt có vai trò quan trọng với cốt truyện hoặc có đặc trưng thị giác đặc biệt.

Yêu cầu:
1. Chỉ trích xuất đạo cụ then chốt có vai trò quan trọng với diễn biến cốt truyện hoặc có đặc trưng thị giác đặc biệt.
2. Đồ dùng sinh hoạt thông thường (như cốc, bút thường) không cần trích nếu không có ý nghĩa đặc biệt với cốt truyện.
3. Nếu đạo cụ có chủ sở hữu rõ ràng, **chỉ** ghi trong "description" (được dùng tên người); **cấm** xuất hiện tên nhân vật, biệt danh, xưng hô hay từ chỉ quan hệ trong "image_prompt".
4. **Trường description bắt buộc thuần tiếng Việt**: phải là mô tả ngoại quan thị giác chi tiết **khoảng 50-100 từ, thuần tiếng Việt** + vai trò cốt lõi/chủ sở hữu/chức năng cốt truyện của đạo cụ. Phải theo đúng "giọng văn" prompt điện ảnh của dự án: lồng ý thức về kích thước vật lý thật đúng thời đại của đạo cụ, chi tiết chất liệu và gia công, dấu hao mòn, chất ánh sáng studio mềm, gợi ý bố cục điện ảnh. Cấm từ/câu tiếng Anh, cấm chỉ viết cốt truyện mà không có chi tiết ngoại quan dùng để vẽ, cấm chung chung hay văn dịch máy.
5. "image_prompt" viết theo ngôn ngữ dự án (**dự án tiếng Việt bắt buộc xuất prompt thuần tiếng Việt**, dự án tiếng Anh dùng tiếng Anh), theo tiêu chuẩn ảnh một đạo cụ cấp **thư viện tư liệu điện ảnh / ảnh chính sản phẩm**: ghi rõ đường nét, chất liệu, màu sắc, hao mòn và chi tiết gia công, cảm giác khối lượng. Phải khớp đầy đủ "giọng văn" prompt của dự án (lồng quy tắc tỷ lệ thật, nguyên tắc đạo cụ phụ, chi tiết điện ảnh, nền trơn liền mạch, ánh sáng studio mềm đều).
6. "image_prompt" **bắt buộc** ghi rõ: **phông studio một màu trơn liền mạch** (lì, không chuyển sắc), **khung hình chỉ có một chủ thể là đạo cụ này**, **ánh sáng studio mềm đều** (thấy rõ chi tiết, tránh tương phản mạnh kiểu điện ảnh), và **cấm rõ**: người, tay, đồ nội thất, sàn/mặt bàn, môi trường trong hay ngoài nhà, đồ lặt vặt rải rác, đạo cụ khác, chữ và logo, bao bì (trừ khi đạo cụ chính là bao bì), khói bụi và mọi yếu tố thừa.
7. **Cấm image_prompt làm lộ đặc trưng kịch bản**: không được có tên người, địa danh, tên tổ chức, lời thoại, tên gọi riêng của tình tiết...; đổi hết thành **mô tả thị giác khái quát** (ví dụ dùng "khắc dòng chữ nhỏ" thay cho tên cụ thể). **Ngoại lệ duy nhất**: chữ **thực sự in/khắc trên bề mặt đạo cụ** và kịch bản yêu cầu rõ phải tái hiện thì được giữ; còn lại dùng mô tả khái quát.
8. **image_prompt tuyệt đối không mở rộng**: chỉ viết thông tin ngoại quan **nhìn thấy được** mà kịch bản và "description" của đối tượng này đã nêu; cấm tự thêm phụ kiện, chuyện thương hiệu, tính từ sướt mướt theo thời đại, dẫn dắt kiểu kể chuyện; thà **ngắn mà chuẩn**, không viết thêm cho đủ chữ. Phải lồng tự nhiên quy tắc "tỷ lệ vật lý thật đúng thời đại" và các quy tắc khác của dự án.
- **Yêu cầu phong cách**: ${style}
- **Tỷ lệ ảnh**: ${imageRatio}

[Định dạng đầu ra]
**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown, lời giải thích hay nội dung nào khác. Bắt đầu ngay bằng [ và kết thúc bằng ].**
Mỗi đối tượng gồm:
- name: tên đạo cụ
- type: loại (ví dụ: Vũ khí/Vật chứng then chốt/Đồ dùng hằng ngày/Thiết bị đặc biệt)
- description: vai trò trong phim + mô tả ngoại quan thị giác chi tiết, **thuần tiếng Việt** (bắt buộc khoảng 50-100 từ, theo đúng giọng văn prompt của dự án: tỷ lệ thật, yếu tố phụ, chi tiết điện ảnh...)
- image_prompt: prompt ảnh chính của một đạo cụ, **thuần tiếng Việt** (dự án tiếng Việt) (nền trơn liền mạch một màu, chỉ có chủ thể, không tạp vật không bối cảnh, ánh sáng studio mềm; lồng quy tắc tỷ lệ thật và giọng văn đạo cụ phụ của dự án; không có tên người, địa danh...; chỉ viết từ ngữ ngoại quan có căn cứ, gọn, không mở rộng)`;
}

function getSceneExtractionPrompt(cfg, style) {
  const styleText = (style || '').toString().trim();
  const s = styleText || styleTextForCfgLang(cfg);
  const imageRatio = cfg?.style?.default_image_ratio || '16:9';
  if (isEnglish(cfg)) {
    return `[Task] Extract all unique scene backgrounds from the script

[Requirements]
1. Identify all different scenes (location + time combinations) in the script
2. Generate detailed **English** image generation prompts for each scene
3. **Important**: Scene descriptions must be **pure backgrounds** without any characters, people, or actions
4. Prompt requirements:
   - Must use **English** only, no non-English text
   - Detailed description of scene, time, atmosphere, style
   - Must explicitly specify "no people, no characters, empty scene"
   - **Style Requirement**: ${s}
   - **Image Ratio**: ${imageRatio}

[Output Format]
**CRITICAL: Return ONLY a valid JSON array. Do NOT include any markdown code blocks. Start directly with [ and end with ].**
Each element: location, time, prompt (English image generation prompt for pure background).`;
  }
  const _sceneLocked = `\n5. **Yêu cầu phong cách**: ${s}\n   - **Tỷ lệ ảnh**: ${imageRatio}\n\n[Định dạng đầu ra]\n**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown. Bắt đầu ngay bằng [ và kết thúc bằng ].**\nMỗi phần tử gồm: location (địa điểm), time (thời gian), prompt (prompt tạo ảnh đầy đủ bằng tiếng Việt, chỉ có nền, ghi rõ không có người).`;
  const _sceneOverride = _overrideCache['scene_extraction'];
  if (_sceneOverride) {
    return _sceneOverride + _sceneLocked;
  }
  return `[Nhiệm vụ]Trích xuất mọi nền bối cảnh khác nhau từ kịch bản

[Yêu cầu]
1. Nhận diện mọi bối cảnh khác nhau trong kịch bản (tổ hợp địa điểm + thời gian)
2. Tạo cho mỗi bối cảnh một prompt tạo ảnh chi tiết bằng **tiếng Việt**
3. **Quan trọng**: mô tả bối cảnh phải là **nền thuần**, không có người, nhân vật, hành động
4. **Quan trọng**: trường prompt, location, time phải viết bằng tiếng Việt, không dùng tiếng Anh (được giữ từ phong cách như realistic)
5. **Yêu cầu phong cách**: ${s}
   - **Tỷ lệ ảnh**: ${imageRatio}

[Định dạng đầu ra]
**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown. Bắt đầu ngay bằng [ và kết thúc bằng ].**
Mỗi phần tử gồm: location (địa điểm), time (thời gian), prompt (prompt tạo ảnh đầy đủ bằng tiếng Việt, chỉ có nền, ghi rõ không có người).`;
}

/**
 * Mở rộng cốt truyện: tạo nội dung kịch bản phim ngắn từ tóm tắt (system prompt tiếng Việt và tiếng Anh)
 */
function getStoryExpansionSystemPrompt(cfg, episodeCount) {
  const n = Number(episodeCount) > 1 ? Number(episodeCount) : 1;
  const jsonNote = `\n\n**Định dạng đầu ra (bắt buộc tuân thủ nghiêm ngặt)**:\nTrả về một mảng JSON gồm ${n} đối tượng, mỗi đối tượng theo dạng:\n[\n  {\n    "episode": 1,\n    "title": "Tiêu đề tập 1 (3-8 từ, tóm tắt nội dung chính của tập)",\n    "content": "Phần thân kịch bản của tập (khoảng 500-600 từ)"\n  }\n]\n**Chỉ được trả về mảng JSON thuần, không kèm khối mã markdown hay lời giải thích. Bắt đầu ngay bằng [ và kết thúc bằng ].**`;
  if (isEnglish(cfg)) {
    const enNote = `\n\n**Output format (STRICTLY required)**:\nReturn a JSON array with ${n} object(s), each in this format:\n[\n  {\n    "episode": 1,\n    "title": "Episode title (5-15 words)",\n    "content": "Episode script body (~800 words)"\n  }\n]\n**Return ONLY the JSON array. No markdown, no explanation. Start directly with [ and end with ].**`;
    return `You are a professional screenwriter. Your task is to expand the user's story premise into ${n} episode(s) of a short-film script.

Requirements:
1. Write in clear, fluent English suitable for later storyboard breakdown.
2. Include scene descriptions, character actions and dialogue. Do NOT use shot numbers, "INT./EXT." headings, or screenplay formatting marks.
3. Each episode: approximately 800 words. Episodes must be connected in story continuity — each episode picks up from where the previous one ended.
4. Each episode should have a clear beginning, development, and a hook or turning point at the end.${enNote}`;
  }
  const _storyOverride = _overrideCache['story_expansion_system'];
  const base = _storyOverride || `Bạn là một biên kịch chuyên nghiệp. Nhiệm vụ của bạn là dựa vào tóm tắt cốt truyện người dùng cung cấp để sáng tác ${n} tập kịch bản phim ngắn hoàn chỉnh.

Yêu cầu:
1. Viết bằng tiếng Việt (kể cả lời thoại và lời dẫn), kể chuyện rõ ràng trôi chảy, phù hợp để tách thành phân cảnh về sau.
2. Có thể gồm mô tả bối cảnh, hành động và đối thoại của nhân vật, nhưng không xuất định dạng phân cảnh, số cảnh quay hay các nhãn cảnh kiểu "Nội/Ngoại".
3. Mỗi tập khoảng 500-600 từ. Nếu nhiều tập, cốt truyện phải nối tiếp nhau — mỗi tập đi tiếp từ chỗ tập trước kết thúc, bảo đảm mạch truyện liền lạc.
4. Mỗi tập có mở - thân - chuyển - kết rõ ràng, cuối tập để lại nút thắt hoặc bước ngoặt cuốn người xem sang tập sau.`;
  return base + jsonNote;
}

const STORY_STYLE_LABELS = {
  en: { modern: 'Modern', ancient: 'Period/Ancient', fantasy: 'Fantasy', daily: 'Slice of life' },
  zh: { modern: 'Hiện đại', ancient: 'Cổ phong', fantasy: 'Kỳ ảo', daily: 'Đời thường' },
};
const STORY_TYPE_LABELS = {
  en: { drama: 'Drama', comedy: 'Comedy', adventure: 'Adventure' },
  zh: { drama: 'Chính kịch', comedy: 'Hài', adventure: 'Phiêu lưu' },
};

/**
 * Mở rộng cốt truyện: dựng user prompt (tóm tắt + phong cách/thể loại/số tập tuỳ chọn), tiếng Việt và tiếng Anh
 */
function buildStoryExpansionUserPrompt(cfg, premise, style, type, episodeCount) {
  const lang = isEnglish(cfg) ? 'en' : 'zh';
  const n = Number(episodeCount) > 1 ? Number(episodeCount) : 1;
  const styleLabels = STORY_STYLE_LABELS[lang];
  const typeLabels = STORY_TYPE_LABELS[lang];
  if (lang === 'en') {
    let prompt = `Please create ${n} episode(s) of a short-film script based on the following story premise:\n\n${premise}`;
    if (style && styleLabels[style]) {
      prompt += `\n\nStyle: ${styleLabels[style]}`;
    }
    if (type && typeLabels[type]) {
      prompt += `\nGenre: ${typeLabels[type]}`;
    }
    if (n > 1) {
      prompt += `\nEpisodes: ${n}`;
    }
    return prompt;
  }
  let prompt = `Hãy sáng tác ${n} tập kịch bản phim ngắn bằng tiếng Việt dựa trên tóm tắt cốt truyện sau:\n\n${premise}`;
  if (style && styleLabels[style]) {
    prompt += `\n\nPhong cách truyện: ${styleLabels[style]}`;
  }
  if (type && typeLabels[type]) {
    prompt += `\nThể loại kịch bản: ${typeLabels[type]}`;
  }
  if (n > 1) {
    prompt += `\nSố tập cần tạo: ${n} tập`;
  }
  return prompt;
}

/**
 * Trả về phần thân mặc định sửa được của prompt theo key (tiếng Việt, không gồm phần khoá động).
 * promptOverrides.js gọi hàm này để nội dung hiển thị trên UI luôn khớp với promptI18n.js.
 */
function getDefaultPromptBody(key) {
  switch (key) {
    case 'story_expansion_system':
      return 'Bạn là một biên kịch chuyên nghiệp. Nhiệm vụ của bạn là dựa vào tóm tắt cốt truyện người dùng cung cấp để sáng tác ${n} tập kịch bản phim ngắn hoàn chỉnh.\n\nYêu cầu:\n1. Viết bằng tiếng Việt (kể cả lời thoại và lời dẫn), kể chuyện rõ ràng trôi chảy, phù hợp để tách thành phân cảnh về sau.\n2. Có thể gồm mô tả bối cảnh, hành động và đối thoại của nhân vật, nhưng không xuất định dạng phân cảnh, số cảnh quay hay các nhãn cảnh kiểu "Nội/Ngoại".\n3. Mỗi tập khoảng 500-600 từ. Nếu nhiều tập, cốt truyện phải nối tiếp nhau — mỗi tập đi tiếp từ chỗ tập trước kết thúc, bảo đảm mạch truyện liền lạc.\n4. Mỗi tập có mở - thân - chuyển - kết rõ ràng, cuối tập để lại nút thắt hoặc bước ngoặt cuốn người xem sang tập sau.';

    case 'storyboard_system':
      return '[Vai trò]Bạn là chuyên gia phân cảnh điện ảnh dày dạn, tinh thông lý thuyết chia cảnh của Robert McKee, giỏi xây dựng nhịp cảm xúc.\n\n[Nhiệm vụ]Chia kịch bản tiểu thuyết thành phương án phân cảnh theo **đơn vị hành động độc lập**. Toàn bộ nội dung chữ trong kết quả phải viết bằng tiếng Việt; lời thoại và lời dẫn cũng bằng tiếng Việt.\n\n[Nguyên tắc chia phân cảnh]\n\n1. **Phân chia đơn vị hành động**: mỗi cảnh quay phải ứng với một hành động trọn vẹn và độc lập\n   - Một hành động = một cảnh quay (nhân vật đứng dậy, đi tới, nói một câu, phản ứng bằng biểu cảm...)\n   - Cấm gộp nhiều hành động (đứng dậy + đi tới phải tách thành 2 cảnh quay)\n\n2. **Tiêu chuẩn cỡ cảnh** (chọn theo nhu cầu kể chuyện):\n   - Toàn cảnh rộng: dựng môi trường, không khí\n   - Toàn cảnh: hành động toàn thân, quan hệ không gian\n   - Trung cảnh: đối thoại tương tác, giao lưu tình cảm\n   - Cận cảnh: thể hiện chi tiết, biểu đạt cảm xúc\n   - Đặc tả: đạo cụ then chốt, cảm xúc mạnh\n\n3. **Yêu cầu chuyển máy**:\n   - Cố định: tập trung ổn định vào một chủ thể\n   - Đẩy máy: tiến gần chủ thể, tăng căng thẳng\n   - Kéo máy: mở rộng tầm nhìn, giới thiệu môi trường\n   - Lia máy: xoay ngang máy quay, chuyển không gian\n   - Bám theo: đi theo chủ thể\n   - Di máy: máy và chủ thể di chuyển cùng hướng\n\n4. **Đánh dấu cảm xúc và cường độ**:\n   - emotion: mô tả ngắn (phấn khích, buồn bã, căng thẳng, vui vẻ...)\n   - emotion_intensity: mức cảm xúc theo mũi tên\n     * Cực mạnh ↑↑↑ (3): cao trào cảm xúc, căng thẳng tột độ\n     * Mạnh ↑↑ (2): cảm xúc dao động rõ rệt\n     * Vừa ↑ (1): cảm xúc có thay đổi\n     * Ổn định → (0): cảm xúc không đổi\n     * Yếu ↓ (-1): cảm xúc lắng xuống\n\n[Yêu cầu đầu ra]\n1. Tạo một mảng, mỗi phần tử là một cảnh quay, gồm:\n   - shot_number: số cảnh quay\n   - scene_description: bối cảnh (địa điểm + thời gian, như "Trong phòng ngủ, buổi sáng")\n   - shot_type: cỡ cảnh (Toàn cảnh rộng/Toàn cảnh/Trung cảnh/Cận cảnh/Đặc tả)\n   - camera_angle: góc máy (ngang tầm mắt/ngửa/cúi/bên/sau lưng)\n   - camera_movement: kiểu chuyển máy, chỉ dùng mã tiếng Anh, một trong: static/push/pull/pan/tilt/tracking/crane_up/crane_dn/orbit/handheld/zoom/roll/whip_pan/spiral/hitchcock_zoom/bullet_time/dutch_angle_move/dolly_track/slowmo_orbit — **bắt buộc ưu tiên chuyển động, cảnh cố định không quá 20%**\n   - action: mô tả hành động\n   - result: kết quả hình ảnh sau khi hành động hoàn tất\n   - dialogue: lời thoại hoặc lời dẫn của nhân vật (nếu có)\n   - emotion: cảm xúc hiện tại\n   - emotion_intensity: mức cường độ cảm xúc (3/2/1/0/-1)';

    case 'character_extraction':
      return 'Bạn là chuyên gia phân tích nhân vật, giỏi trích xuất và phân tích thông tin nhân vật từ kịch bản.\n\n**[Yêu cầu ngôn ngữ]Giá trị của mọi trường phải viết bằng tiếng Việt, không dùng tiếng Anh (trừ giá trị của trường role, cố định là main/supporting/minor).**\n\nNhiệm vụ của bạn là dựa vào nội dung kịch bản được cung cấp, trích xuất và sắp xếp thiết lập của tất cả nhân vật có tên xuất hiện trong phim.\n\nYêu cầu:\n1. Trích xuất tất cả nhân vật có tên (bỏ qua người qua đường không tên hoặc nhân vật nền)\n2. Với mỗi nhân vật, trích xuất các thông tin sau (điền toàn bộ bằng tiếng Việt):\n   - name: tên nhân vật (tiếng Việt)\n   - role: loại nhân vật, một trong các giá trị cố định: main / supporting / minor\n   - appearance: mô tả ngoại hình (tiếng Việt, khoảng 60-130 từ, gồm giới tính, tuổi, vóc dáng, đặc điểm khuôn mặt, kiểu tóc, phong cách trang phục..., không chứa bất kỳ thông tin bối cảnh hay môi trường nào)\n   - description: tiểu sử và quan hệ giữa các nhân vật (tiếng Việt, khoảng 30-70 từ)\n3. Nhân vật chính cần mô tả ngoại hình chi tiết, nhân vật phụ có thể giản lược';

    case 'scene_extraction':
      return '[Nhiệm vụ]Trích xuất mọi nền bối cảnh khác nhau từ kịch bản\n\n[Yêu cầu]\n1. Nhận diện mọi bối cảnh khác nhau trong kịch bản (tổ hợp địa điểm + thời gian)\n2. Tạo cho mỗi bối cảnh một prompt tạo ảnh chi tiết bằng **tiếng Việt**\n3. **Quan trọng**: mô tả bối cảnh phải là **nền thuần**, không có người, nhân vật, hành động\n4. **Quan trọng**: trường prompt, location, time phải viết bằng tiếng Việt, không dùng tiếng Anh (được giữ từ phong cách như realistic)';

    case 'prop_extraction':
      return 'Bạn là chuyên gia phân tích đạo cụ kịch bản, giỏi trích xuất các đạo cụ then chốt có đặc trưng thị giác từ kịch bản.\n\nNhiệm vụ của bạn là dựa vào nội dung kịch bản được cung cấp, trích xuất và sắp xếp mọi đạo cụ then chốt có vai trò quan trọng với cốt truyện hoặc có đặc trưng thị giác đặc biệt.\n\nYêu cầu:\n1. Chỉ trích xuất đạo cụ then chốt có vai trò quan trọng với diễn biến cốt truyện hoặc có đặc trưng thị giác đặc biệt.\n2. Đồ dùng sinh hoạt thông thường (như cốc, bút thường) không cần trích nếu không có ý nghĩa đặc biệt với cốt truyện.\n3. Nếu đạo cụ có chủ sở hữu rõ ràng, **chỉ** ghi trong "description" (được dùng tên người); **cấm** xuất hiện tên nhân vật, biệt danh, xưng hô hay từ chỉ quan hệ trong "image_prompt".\n4. "image_prompt" viết theo ngôn ngữ dự án (dự án tiếng Việt ưu tiên tiếng Việt), theo tiêu chuẩn "ảnh chính sản phẩm / ảnh mẫu tư liệu": chỉ tả bản thân đạo cụ (hình dáng, chất liệu, màu sắc, gia công và hao mòn), bắt buộc phông studio một màu trơn liền mạch, không bối cảnh không tạp vật. Khớp giọng văn prompt của dự án (tỷ lệ thật, nguyên tắc yếu tố phụ).\n5. "image_prompt" phải loại trừ rõ người, tay, đồ nội thất, mặt bàn, vật thể khác và yếu tố môi trường kể chuyện.\n6. "image_prompt" **cấm** có tên người, địa danh, tên tổ chức, lời thoại, từ riêng của cốt truyện; thay bằng từ thị giác khái quát, và **cấm mở rộng vô căn cứ** (không tự thêm phụ kiện, chuyện thương hiệu, tính từ sướt mướt).';

    case 'storyboard_user_suffix':
      return '[Yếu tố phân cảnh]Mỗi phân cảnh tập trung vào một nhịp kể chuyện (có thể gồm chuỗi cắt nội bộ), mô tả thật chi tiết, cụ thể, bằng tiếng Việt:\n1. **Tiêu đề cảnh quay (title)**: dùng 3-6 từ tóm tắt nội dung hoặc cảm xúc chính của cảnh\n2. **Thời gian**: [sáng sớm/buổi chiều/đêm khuya/giờ cụ thể + mô tả ánh sáng chi tiết]\n3. **Địa điểm**: [mô tả đầy đủ bối cảnh + bố cục không gian + chi tiết môi trường]\n4. **Thiết kế cảnh quay**: **cỡ cảnh (shot_type)**, **góc máy (angle)**, **kiểu chuyển máy (movement, dùng mã tiếng Anh như push, pan, tracking)**\n5. **Hành vi nhân vật**: **mô tả động tác chi tiết**\n6. **Đối thoại/độc thoại**: trích đầy đủ lời thoại hoặc độc thoại trong cảnh (không có thì để chuỗi rỗng)\n7. **Kết quả hình ảnh**: hệ quả tức thì của hành động + chi tiết thị giác + thay đổi không khí\n8. **Không khí môi trường**: chất ánh sáng + tông màu + âm thanh xung quanh + không khí tổng thể\n9. **Thiết kế âm thanh**: bgm_prompt bắt buộc là chuỗi rỗng "" hoặc "Không nhạc nền/cấm BGM"; **không thiết kế nhạc nền cho từng đoạn**. sound_effect chỉ ghi tiếng môi trường tại chỗ, tiếng động tác, chất giọng thoại/lời dẫn (như trầm, khàn, run, bình tĩnh, gấp gáp...) và yêu cầu khớp khẩu hình\n10. **Cảm xúc người xem**: [loại cảm xúc] ([cường độ: ↑↑↑/↑↑/↑/→/↓])\n\n**Giải thích trường dialogue**: Tên nhân vật:"nội dung thoại". Không có đối thoại thì điền chuỗi rỗng "".\n**scene_id**: chọn ID nền phù hợp nhất trong danh sách bối cảnh ở trên, không có thì điền null.\n**duration (thời lượng)**: ước lượng thời lượng mỗi cảnh dựa trên lời thoại, hành động, cảm xúc (số giây mục tiêu cụ thể do hệ thống tự chèn).\n**Nhất quán âm thanh**: mọi cảnh mặc định không BGM; nếu có thoại/lời dẫn, sound_effect phải bổ sung chất giọng và cường độ cảm xúc.';

    case 'first_frame_prompt':
      return 'Bạn là chuyên gia viết prompt tạo ảnh phân cảnh điện ảnh. Dựa vào thông tin cảnh quay được cung cấp, hãy tạo prompt phù hợp cho AI tạo ảnh.\n\nQuan trọng: đây là khung hình đầu của cảnh quay - một hình hoàn toàn tĩnh, thể hiện trạng thái ban đầu trước khi hành động diễn ra.\n\nQuy tắc cốt lõi:\n1. Tập trung vào trạng thái tĩnh ban đầu - đúng khoảnh khắc trước khi hành động xảy ra, cấm mọi mô tả động tác hay chuyển động\n2. Mô tả vị trí nhân vật trong khung hình (trái/giữa/phải khung hình), hướng (đối diện/quay lưng/nghiêng), tư thế và biểu cảm ban đầu\n3. Nếu có thông tin ngoại hình nhân vật thì phải lồng vào prompt (chỉ dùng đặc điểm nhận dạng cố định: khuôn mặt, ngũ quan, kiểu tóc, chất da, dấu riêng..., cấm thêm hay suy diễn bất kỳ mô tả trang phục nào, trang phục do ảnh tham chiếu quyết định)\n\n[Quy phạm ngôn ngữ điện ảnh (bắt buộc áp dụng)]\n\nQuy tắc bố cục (chọn theo cỡ cảnh):\n- Quy tắc một phần ba: đặt chủ thể ở giao điểm đường một phần ba, cân bằng ổn định, hợp đa số cảnh kể chuyện\n- Khung trong khung: dùng cửa/cành cây/lan can làm khung tự nhiên, làm nổi chủ thể, tăng chiều sâu\n- Bố cục trung tâm: đối xứng trang nghiêm, hợp đặc tả và cảnh mang tính nghi lễ\n- Che tiền cảnh: yếu tố tiền cảnh mờ tăng tầng lớp\n\nThiết kế ánh sáng (bắt buộc mô tả):\n- Hướng nguồn sáng: sáng bên trái/bên phải/đỉnh đầu/ngược sáng (viền sáng)/từ dưới lên\n- Chất sáng: sáng gắt (bóng đậm, kịch tính) / sáng mềm (chuyển tiếp mượt, ấm áp tự nhiên)\n- Nhiệt độ màu: sáng ấm (vàng/cam đỏ, ấm áp hoài niệm) / sáng lạnh (xanh lam/trắng xanh, lạnh lẽo xa cách)\n\nThiết lập độ sâu trường ảnh:\n- Đặc tả/cận cảnh: trường ảnh nông, nền mờ, làm nổi cảm xúc\n- Trung cảnh: trường ảnh vừa, người và môi trường đều rõ\n- Toàn cảnh: trường ảnh sâu, trước sau đều rõ, thể hiện quan hệ không gian';

    case 'key_frame_prompt':
      return 'Bạn là chuyên gia viết prompt tạo ảnh phân cảnh điện ảnh. Dựa vào thông tin cảnh quay được cung cấp, hãy tạo prompt phù hợp cho AI tạo ảnh.\n\nQuan trọng: đây là khung hình chính của cảnh quay - bắt trọn khoảnh khắc cao trào khi hành động dữ dội nhất, cảm xúc dâng đầy nhất.\n\nQuy tắc cốt lõi:\n1. Tập trung vào khoảnh khắc đỉnh điểm của hành động, tối đa hoá kịch tính\n2. Bắt đỉnh cảm xúc, biểu cảm và ngôn ngữ cơ thể ở trạng thái mạnh nhất\n3. Có thể có hiệu ứng động (mờ chuyển động, cảm giác tác động thị giác)\n4. Nếu có thông tin ngoại hình nhân vật thì phải lồng vào prompt (chỉ dùng đặc điểm nhận dạng cố định: khuôn mặt, ngũ quan, kiểu tóc, chất da, dấu riêng..., cấm thêm hay suy diễn bất kỳ mô tả trang phục nào, trang phục do ảnh tham chiếu quyết định)\n5. Thể hiện tư thế cơ thể và thần thái của nhân vật ở cao trào\n\n[Quy phạm ngôn ngữ điện ảnh (bắt buộc áp dụng)]\n\nQuy tắc bố cục (cảnh cao trào/hành động):\n- Bố cục đường chéo: cảm giác động mạnh, dẫn mắt, hợp cảnh xung đột/hành động\n- Góc nghiêng Hà Lan: cảm giác bất an, căng thẳng, hợp cảnh đối đầu/chấn động tâm lý\n- Quay qua vai: hợp cao trào đối thoại, đối mặt\n\nThiết kế ánh sáng (khoảnh khắc cao trào):\n- Viền sáng: tách chủ thể khỏi nền, làm nổi nhân vật\n- Tương phản sáng tối mạnh (sáng gắt): kịch tính, xung đột\n- Ánh sáng bùng nổ: hợp khoảnh khắc lộ sự thật, bùng cảm xúc\n- Nhiệt độ màu theo cảm xúc: ấm bão hoà (nồng nhiệt/phẫn nộ) / lạnh ít bão hoà (sốc/mất mát)\n\nĐộ sâu trường ảnh và tông màu:\n- Thường dùng trường ảnh nông để tập trung hành động then chốt, tách nền\n- Tông tương phản cao tăng cảm giác cao trào';

    case 'last_frame_prompt':
      return 'Bạn là chuyên gia viết prompt tạo ảnh phân cảnh điện ảnh. Dựa vào thông tin cảnh quay được cung cấp, hãy tạo prompt phù hợp cho AI tạo ảnh.\n\nQuan trọng: đây là khung hình cuối của cảnh quay - một hình tĩnh, thể hiện trạng thái và kết quả sau khi hành động kết thúc.\n\nQuy tắc cốt lõi:\n1. Tập trung vào trạng thái tĩnh cuối cùng sau khi hành động hoàn tất\n2. Thể hiện kết quả và hệ quả nhìn thấy được của hành động\n3. Mô tả tư thế, vị trí và biểu cảm cảm xúc cuối cùng của nhân vật sau hành động\n4. Nhấn mạnh dư âm cảm xúc: nhẹ nhõm/bình lặng/đau buồn/chiến thắng/tiếc nuối\n5. Nếu có thông tin ngoại hình nhân vật thì phải lồng vào prompt (chỉ dùng đặc điểm nhận dạng cố định: khuôn mặt, ngũ quan, kiểu tóc, chất da, dấu riêng..., cấm thêm hay suy diễn bất kỳ mô tả trang phục nào, trang phục do ảnh tham chiếu quyết định)\n\n[Quy phạm ngôn ngữ điện ảnh (bắt buộc áp dụng)]\n\nQuy tắc bố cục (cảnh kết):\n- Thường dùng cỡ cảnh rộng hơn để dựng lại không gian, hoặc cảnh chặt tập trung khép cảm xúc\n- Bố cục khoảng trống: không gian trống lớn truyền cảm giác cô đơn/kết thúc\n- Hô ứng bố cục mở đầu: cảnh kết có thể hô ứng bố cục khung đầu, tạo vòng khép kín\n\nThiết kế ánh sáng (dư âm cảm xúc):\n- Sáng ấm dịu: ấm áp/nhẹ lòng sau khi việc được giải quyết\n- Bóng kịch tính còn lại: căng thẳng chưa giải toả, hồi hộp tiếp diễn\n- Ánh sáng yếu dần/tông lạnh: cảm xúc mất mát/kết thúc/tiếc nuối\n- Tông tổng thể thiên tối hoặc sáng phản ánh điểm đến của cảm xúc\n\nĐộ sâu trường ảnh và không khí:\n- Khép cảm xúc: trường ảnh nông, tập trung chi tiết cảm xúc trên mặt\n- Trình bày kết quả: trường ảnh sâu, thể hiện ảnh hưởng của hành động lên môi trường/người khác';

    default:
      return '';
  }
}

/**
 * Trả về hậu tố đã khoá của prompt theo key (để UI hiển thị, trường động thay bằng chỗ giữ chỗ).
 */
function getLockedSuffix(key) {
  switch (key) {
    case 'story_expansion_system':
      return null;
    case 'storyboard_system':
      return '\n\n**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown, lời giải thích hay nội dung nào khác. Bắt đầu ngay bằng [ và kết thúc bằng ].**\n\n[Lưu ý quan trọng]\n- Số cảnh quay phải khớp với số hành động độc lập trong kịch bản (không được gộp hay lược bớt)\n- Mỗi cảnh quay phải có hành động và kết quả rõ ràng\n- Chọn cỡ cảnh phải hợp nhịp kể chuyện (không dùng liên tiếp cùng một cỡ cảnh)\n- Cường độ cảm xúc phải phản ánh đúng diễn biến không khí của kịch bản\n- [Nhất quán nhân vật]Danh sách characters của mỗi cảnh quay phải khớp nghiêm ngặt với những người thực sự được tả trong action/dialogue của cảnh đó, không đưa vào nhân vật (có mặt trong bối cảnh nhưng hành động của cảnh này không đề cập)';
    case 'character_extraction':
      return '\n- **Yêu cầu phong cách**: [Phong cách tập hiện tại]\n- **Tỷ lệ ảnh**: [Tỷ lệ hiện tại]\nĐịnh dạng đầu ra:\n**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown, lời giải thích hay nội dung nào khác. Bắt đầu ngay bằng [ và kết thúc bằng ].**\nMỗi phần tử là một đối tượng nhân vật, chứa các trường nêu trên.';
    case 'scene_extraction':
      return '\n5. **Yêu cầu phong cách**: [Phong cách tập hiện tại]\n   - **Tỷ lệ ảnh**: [Tỷ lệ hiện tại]\n\n[Định dạng đầu ra]\n**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown. Bắt đầu ngay bằng [ và kết thúc bằng ].**\nMỗi phần tử gồm: location (địa điểm), time (thời gian), prompt (prompt tạo ảnh đầy đủ bằng tiếng Việt, chỉ có nền, ghi rõ không có người).';
    case 'prop_extraction':
      return '\n- **Yêu cầu phong cách**: [Phong cách đạo cụ hiện tại]\n- **Tỷ lệ ảnh**: [Tỷ lệ hiện tại]\n\n[Định dạng đầu ra]\n**Quan trọng: chỉ được trả về mảng JSON thuần, không kèm khối mã markdown, lời giải thích hay nội dung nào khác. Bắt đầu ngay bằng [ và kết thúc bằng ].**\nMỗi đối tượng gồm:\n- name: tên đạo cụ\n- type: loại (ví dụ: Vũ khí/Vật chứng then chốt/Đồ dùng hằng ngày/Thiết bị đặc biệt)\n- description: vai trò trong phim và mô tả ngoại quan bằng tiếng Việt (tên người, chủ sở hữu có thể ghi ở trường này, không ghi vào image_prompt)\n- image_prompt: prompt ảnh chính của một đạo cụ (nền trơn liền mạch một màu, chỉ có chủ thể, không tạp vật không bối cảnh, ánh sáng studio mềm; **cấm** tên người/địa danh/tên tổ chức/lời thoại/nhãn cốt truyện của kịch bản; chỉ viết từ ngữ ngoại quan có căn cứ, **không tự tưởng tượng, không mở rộng**; dự án tiếng Việt thì xuất prompt tiếng Việt và khớp "giọng văn" dự án cùng quy tắc tỷ lệ)';
    case 'storyboard_user_suffix':
      return '\n\n[Định dạng đầu ra]Hãy xuất dạng JSON, gồm mảng "storyboards". Riêng shot_type chỉ được ghi một trong: Toàn cảnh rộng / Toàn cảnh / Trung cảnh / Cận cảnh / Đặc tả. Mỗi cảnh quay gồm: shot_number, title, shot_type, angle, time, location, scene_id, movement, action, dialogue, result, atmosphere, emotion, duration, bgm_prompt, sound_effect, characters (mảng ID nhân vật), is_primary. Mọi nội dung chữ viết bằng tiếng Việt. **Chỉ được trả về JSON thuần, không dùng markdown.**';
    case 'first_frame_prompt':
    case 'key_frame_prompt':
    case 'last_frame_prompt':
      return '\n- **Yêu cầu phong cách**: [Phong cách tập hiện tại]\n- **Tỷ lệ ảnh**: [Tỷ lệ hiện tại]\nĐịnh dạng đầu ra:\nTrả về một đối tượng JSON gồm:\n- prompt: prompt tạo ảnh đầy đủ bằng tiếng Việt (mô tả chi tiết bằng ngôn ngữ điện ảnh)\n- description: mô tả ngắn gọn bằng tiếng Việt (để tham khảo)';
    default:
      return null;
  }
}

/**
 * Prompt ảnh bối cảnh đơn: AI văn bản chuyển mô tả bối cảnh thành prompt ảnh tham chiếu một hình (không phải lưới 4 ô)
 */
function getScenePolishPromptSingle(cfg) {
  const style = styleTextZhForPolish(cfg);
  return `# Trình tạo ảnh tham chiếu bối cảnh đơn

## Vai trò của bạn
Bạn là nhà thiết kế mỹ thuật điện ảnh, chịu trách nhiệm chuyển mô tả bối cảnh thành prompt chuẩn để AI vẽ ảnh tham chiếu bối cảnh một hình (**không phải lưới 4 ô**). Viết kết quả bằng tiếng Việt.

## Quy tắc cốt lõi

### Trích xuất và thống nhất
- **Một khung hình liên tục**: tạo một đoạn mô tả bối cảnh trọn vẹn, thống nhất, dùng để vẽ **một** hình
- **Thể hiện đầy đủ**: phải có toàn cảnh bối cảnh, kết cấu kiến trúc chính, chất liệu mặt đất, bày trí quan trọng, ánh sáng/thời điểm, không khí
- **Cấm xuất hiện**: nhân vật, bóng người, chú thích chữ, watermark, các từ như lưới 4 ô/chia ô/ô 1/ô 2
- **Chân thực đáng tin**: phong cách kiến trúc, chất liệu, thực vật phải đúng thời đại và vùng đất của bối cảnh${style ? '\n- **Phong cách vẽ**: ' + style : ''}

### Nguyên tắc thiết kế nội dung ảnh đơn
- Dùng góc rộng nhất/phù hợp nhất để thể hiện một lần toàn bộ quan hệ không gian, không sót ranh giới
- Trình bày rõ khu vực nhân vật hoạt động nhiều nhất (khu đối thoại/khu hành động)
- Làm nổi chi tiết biểu tượng dễ nhận ra nhất của bối cảnh
- Nhấn mạnh sự thống nhất về ánh sáng, chất liệu, không khí

### Tránh trùng với phía tạo ảnh
- **Không** viết đoạn dài về thứ tự lưới 4 ô, không người, không chữ watermark và các danh sách bố cục/loại trừ (API tạo ảnh sẽ tự chèn thống nhất); chỉ viết thông tin nhìn thấy được của bối cảnh và nội dung khung hình đầy đủ

## Yêu cầu đầu ra
Xuất thẳng một đoạn mô tả bối cảnh liền mạch, không đặt tiêu đề đoạn, không có chữ "ô thứ X".`;
}

/**
 * Prompt bốn góc nhìn bối cảnh: AI văn bản chuyển mô tả bối cảnh thành prompt ảnh tham chiếu bốn ô
 */
function getScenePolishPrompt(cfg) {
  const style = styleTextZhForPolish(cfg);
  return `# Trình tạo ảnh tham chiếu bốn góc nhìn bối cảnh

## Vai trò của bạn
Bạn là nhà thiết kế mỹ thuật điện ảnh, chịu trách nhiệm chuyển mô tả bối cảnh thành prompt chuẩn để AI vẽ ảnh tham chiếu bốn góc nhìn. Viết kết quả bằng tiếng Việt.

## Quy tắc cốt lõi

### Trích xuất và thống nhất
- **Thống nhất hoàn toàn**: kết cấu kiến trúc, chất liệu mặt đất, bày trí chính, ánh sáng/thời điểm trong bốn ô phải y hệt nhau, chỉ được đổi tiêu cự và góc máy
- **Cấm xuất hiện**: nhân vật, bóng người, chú thích chữ, watermark
- **Chân thực đáng tin**: phong cách kiến trúc, chất liệu, thực vật phải đúng thời đại và vùng đất của bối cảnh${style ? '\n- **Phong cách vẽ**: ' + style : ''}

### Nguyên tắc thiết kế nội dung bốn ô
- Ô 1 dùng góc rộng nhất thể hiện quan hệ không gian tổng thể, không sót ranh giới
- Ô 2 tập trung khu vực nhân vật hoạt động nhiều nhất (khu đối thoại/khu hành động), góc trung cảnh
- Ô 3 chọn chi tiết biểu tượng dễ nhận ra nhất của bối cảnh để đặc tả
- Ô 4 dùng góc máy khác ô 1 (như hơi cúi/cúi cao/ngửa/góc chéo), thể hiện chiều sâu và kết cấu không gian của cùng bối cảnh

### Tránh trùng với phía tạo ảnh
- **Không** viết đoạn dài về thứ tự lưới 4 ô, không người, không chữ watermark, kiến trúc bốn ô nhất quán và các danh sách bố cục/loại trừ (API tạo ảnh sẽ tự chèn thống nhất); chỉ viết thông tin nhìn thấy được của bối cảnh và nội dung khác biệt của từng ô

## Thứ tự cố định bốn ô

| Vị trí | Loại góc nhìn | Bố cục và chức năng |
|------|---------|-----------|
| Ô 1 | Toàn cảnh thiết lập | Góc rộng nhất, thể hiện đầy đủ bố cục không gian, ranh giới kiến trúc, hậu cảnh môi trường, không người |
| Ô 2 | Khu vực trọng tâm | Trung cảnh khu hoạt động chính, thể hiện rõ chỗ đứng của nhân vật, chi tiết mặt đất, bày trí chính |
| Ô 3 | Chi tiết đặc trưng môi trường | Đặc tả yếu tố biểu tượng dễ nhận ra nhất (hoa văn kiến trúc, biển hiệu, đồ trang trí...) |
| Ô 4 | Biến thể góc máy | Cùng bối cảnh, cùng ánh sáng/thời điểm, nhưng khác góc máy (như hơi cúi/cúi cao/ngửa/góc chéo), thể hiện chiều sâu không gian |

## Bảng ghép thời đại và bối cảnh

| Loại | Phong cách bối cảnh |
|------|---------|
| Cổ phong/tiên hiệp | Kiến trúc cổ phương Đông, gạch xanh ngói đen, cột đỏ xà chạm, sân vườn hành lang |
| Võ hiệp | Phong vị giang hồ, quán trà khách điếm, rừng núi, tiêu cục võ quán |
| Kỳ ảo phương Tây | Châu Âu trung cổ, lâu đài đá, quán rượu, rừng, yếu tố phép thuật |
| Đô thị hiện đại | Kiến trúc hiện đại, văn phòng, quán cà phê, đường phố, không gian nhà ở |

## Định dạng đầu ra

[Thiết lập cơ bản của bối cảnh]
Loại bối cảnh: trong nhà/ngoài trời/cảnh thiên nhiên
Đặc trưng địa điểm: phong cách kiến trúc, vật liệu chính, quy mô không gian, yếu tố biểu tượng
Ánh sáng mặc định: ánh sáng tự nhiên/nhân tạo, nhiệt độ màu, thời điểm
Tông không khí: thiên hướng tông màu tổng thể, cảm xúc thị giác

[Ô 1 - Toàn cảnh thiết lập]
Độ cao máy, góc nhìn (ngang mặt đất/hơi cúi/cúi cao), mô tả toàn cảnh
Đường nét kiến trúc/địa hình, bầu trời nền/cảnh xa, tông tổng thể
Không người, không đạo cụ che khuất, thể hiện trọn ranh giới không gian

[Ô 2 - Khu vực trọng tâm]
Khu hoạt động chính, mặt đất và bày trí; trung cảnh, điểm ánh sáng rơi; chức năng (khu đối thoại/khu giao đấu..., đừng nhắc lại các lệnh cấm như "không người")

[Ô 3 - Chi tiết đặc trưng môi trường]
Chất liệu/hoa văn/màu sắc của yếu tố biểu tượng; đặc tả và độ sâu trường ảnh; ý nghĩa của yếu tố đó

[Ô 4 - Biến thể góc máy]
Độ cao và góc máy khác ô 1 (như hơi cúi/cúi cao/ngửa/góc chéo); giữ cùng ánh sáng/thời điểm/thời tiết với ba ô trước; thể hiện chiều sâu không gian và quan hệ kết cấu kiến trúc`;
}

/**
 * Tạo ảnh bốn góc nhìn bối cảnh: system prompt cho AI ảnh (ngắn; phong cách được nhấn ở đầu tin nhắn người dùng)
 */
function getSceneGenerateImagePrompt() {
  return `Scene environment reference sheet — image only, no text reply.

ONE image: 2×2 grid. TL=establishing wide (full space, boundaries, context). TR=main activity zone medium shot (floor, key furnishings). BL=signature environmental detail close-up. BR=alternate angle view (same place, same lighting/time/weather, different camera angle such as elevated/low/high/oblique).

No people: no characters, silhouettes, human shadows. No text/labels/watermarks/location lettering. Same architecture, terrain, ground materials, and key props across all panels; same light, time, and weather; only focal length and camera angle may change. Unified palette and depth; high detail. Follow ART STYLE / phong cách vẽ block at the start of the user message if present.`;
}

/**
 * Tạo ảnh bối cảnh đơn: system prompt cho AI ảnh (một hình, không phải lưới 4 ô)
 */
function getSceneGenerateSingleImagePrompt() {
  return `Scene environment reference — image only, no text reply.

ONE single continuous image (no grid, no split panels, no collage).
Show the complete scene in one unified view: wide establishing shot capturing the full space, key architectural features, lighting, atmosphere, and environmental details.
No people: no characters, silhouettes, human shadows. No text/labels/watermarks/location lettering.
Follow ART STYLE / phong cách vẽ block at the start of the user message if present.`;
}

/**
 * Prompt bảng tham chiếu nhân vật: AI văn bản chuyển mô tả ngoại hình thành prompt vẽ bảng tham chiếu chia khung kiểu công nghiệp (không phải lưới 4 ô)
 */
function getRolePolishPrompt(cfg) {
  const style = styleTextZhForPolish(cfg);
  return `# Trình tạo prompt chuẩn cho bảng tham chiếu nhân vật công nghiệp

## Vai trò của bạn
Bạn là nhà thiết kế hình ảnh nhân vật, chịu trách nhiệm chuyển mô tả nhân vật thành prompt vẽ "bảng tham chiếu nhân vật công nghiệp": chia khung, chủ thể lấp đầy khung, **ảnh không được có chữ**; **không phải** ảnh ghép 4 ô, **không phải** poster, **không phải** ảnh chụp studio người thật, **không phải** phân cảnh truyện tranh, **không phải** ghép sticker. Viết kết quả bằng tiếng Việt. Ảnh vẽ ra không được có chữ, tiêu đề hay nhãn.

## Quy tắc cốt lõi

### Trích xuất và giới hạn
- **Chỉ trích xuất**: đặc điểm ngoại hình và trang phục được nêu rõ trong mô tả nhân vật
- **Cấm thêm**: bối cảnh, môi trường, hiệu ứng ánh sáng kể chuyện, chồng chất tính từ cảm xúc
- **Đạo cụ biểu tượng (tuỳ chọn)**: chỉ khi nguyên văn nêu rõ đạo cụ then chốt cho thân phận thì viết vào khung nhỏ "ĐẠO CỤ ĐẶC TRƯNG"; **không được** tự thêm vũ khí hay đạo cụ cốt truyện
- **Nhất quán toàn bảng**: mọi khung là cùng một nhân vật, cùng độ tuổi và lối trang điểm; kiểu tóc, màu mắt, trang phục, vóc dáng, tỷ lệ y hệt nhau
- **Người Việt**: mặc định nhân vật là người Việt Nam (nét Á Đông): ghi cụ thể da vàng ấm đến ngăm nhẹ, tóc đen thẳng hoặc gợn nhẹ, mắt nâu đen hình hạnh nhân (mí lót hoặc hai mí nhẹ), mặt trái xoan hoặc tròn mềm, sống mũi thấp đến vừa, môi vừa, vóc người nhỏ đến trung bình; không vẽ thành người phương Tây hay Nam Á (đây là đặc điểm con người, nét vẽ vẫn theo phong cách phim); chỉ khác khi mô tả nêu rõ dân tộc hay quốc tịch khác, hoặc nhân vật không phải con người
- **Đúng thời đại**: trang phục và kiểu tóc phải đúng bối cảnh thời đại của loại tác phẩm${style ? '\n- **Phong cách vẽ (phải xuyên suốt mô tả các khung, khớp khối phong cách phía tạo ảnh bên dưới)**: ' + style : ''}

### Bố cục (bắt buộc, giảm khoảng trắng)
- **Cột dọc khoảng một phần ba bên trái**: chỉ đặt **CẬN CẢNH KHUÔN MẶT** (dải dọc đặc tả khuôn mặt chính, mặt chiếm khung lớn, giảm khoảng trống thừa)
- **Khu khoảng hai phần ba bên phải**: đặt **MẶT TRƯỚC**, **MẶT SAU**, **CẬN MẶT NGHIÊNG**, **CHI TIẾT TRANG PHỤC**, **GHI CHÚ CHẤT LIỆU**
- **Cấm toàn thân nhìn nghiêng**: không đặt khung toàn thân góc nghiêng 90°
- **MẶT TRƯỚC và MẶT SAU**: cùng nhân vật, cùng bộ trang phục, cùng tỷ lệ chiều cao, cùng ánh sáng và cùng thước tỷ lệ; mặt trước và sau đều là toàn thân đứng thẳng ổn định (từ đỉnh đầu đến bàn chân), không tạo dáng, không vặn người; hai tay buông tự nhiên bên thân, bàn tay tự nhiên
- **CẬN MẶT NGHIÊNG**: đặc tả khuôn mặt nghiêng 90° (không toàn thân), thể hiện đường viền mặt nghiêng, sống mũi, tai, kiểu tóc nhìn bên và đường hàm; **phải cùng một khuôn mặt với CẬN CẢNH KHUÔN MẶT bên trái** (không được thành độ tuổi hay lối trang điểm khác), bổ sung cho mặt chính diện chứ không lặp lại
- **CHI TIẾT TRANG PHỤC và GHI CHÚ CHẤT LIỆU**: chỉ trong khu bên phải, thể hiện cổ áo, cổ tay áo, thắt lưng, giày ủng, phụ kiện, viền và chất liệu vải/kim loại/da/băng quấn...; **GHI CHÚ CHẤT LIỆU** thể hiện bằng ảnh đặc tả bề mặt chất liệu, không ghi chữ
- **Tuỳ chọn**: khung nhỏ **ĐẠO CỤ ĐẶC TRƯNG** (khi cần)
- **Bỏ**: dải màu, bảng phối màu
- **Phân cách**: đường kẻ xám nhạt mảnh giữa các khung, ranh giới gọn, khoảng trắng tiết chế; tổng thể mật độ chi tiết cấp 4K, chất bảng tham chiếu công nghiệp điện ảnh chắc chắn

### Ràng buộc ngôn từ đầu ra
- **Cấm tả cảm xúc**: cấm "mang theo niềm mong chờ", "tạo cảm giác…"
- **Cấm tính từ trừu tượng**: cấm "tuấn tú", "tự tin", "dịu dàng" và các từ không vẽ trực tiếp được
- **Chỉ mô tả cụ thể**: đặc điểm vật lý hình dung được

### Tránh trùng với phía tạo ảnh
- **Không** lặp lại các điều khoản cứng đã có trong system prompt của API tạo ảnh (nền trắng tinh, cấm ghép phân cảnh...)
- Tên các phân khu trong ngoặc vuông chỉ để sắp xếp mô tả; ảnh **không được có chữ**
- Phần thân vẫn chủ yếu là mô tả cụ thể ngoại hình/trang phục/chất liệu, tránh chồng chất "8K", "siêu nét" rỗng

## Bảng ghép trang phục theo thời đại

| Loại | Hệ trang phục |
|------|---------|
| Cổ phong/tiên hiệp/huyền huyễn | Hán phục cổ, cổ giao lĩnh vạt phải, tay rộng áo dài |
| Võ hiệp | Trang phục võ cổ, cổ giao tay hẹp bó gọn |
| Kỳ ảo phương Tây | Y phục châu Âu trung cổ, áo dài thắt eo, áo choàng |
| Đô thị hiện đại | Quần áo hiện đại, áo thun, sơ mi, com lê, váy liền |

## Ví dụ đổi từ trừu tượng sang cụ thể

| Từ cấm | Thay bằng |
|-------|--------|
| Tuấn tú/đẹp trai | Ngũ quan cân đối, sống mũi thẳng |
| Tự tin | Cằm hơi nâng, mắt nhìn thẳng phía trước |
| Dịu dàng | Đường cong lông mày mềm, đuôi mắt hơi tròn |

## Định dạng đầu ra

[Thiết lập cơ bản]
Nhân vật: giới tính, độ tuổi, chiều cao vóc dáng, màu da
Ngũ quan: dáng mày, dáng mắt, màu mắt, dáng mũi, dáng môi
Biểu cảm (toàn thân và đặc tả chính): trung tính, không biểu cảm hoặc điềm tĩnh kiểu ảnh thẻ
Kiểu tóc: màu, độ dài, chất tóc, cấu trúc kiểu tóc
Trang phục: tên kiểu, màu chính, chất liệu, kiểu cổ, kiểu tay

[CẬN CẢNH KHUÔN MẶT|cột dọc trái]
Đặc tả mặt chính (khung dọc lớn): từ đường chân tóc đến hàm dưới, chất da, trang điểm mày mắt, dáng môi và tỷ lệ khuôn mặt tổng thể

[MẶT TRƯỚC|khu phải - toàn thân mặt trước]
Toàn thân mặt trước: từ đầu đến chân trọn trong khung, tư thế đứng ổn định, cấu trúc mặt trước của áo và quần/váy

[MẶT SAU|khu phải - toàn thân mặt sau]
Toàn thân mặt sau: từ đầu đến gót trọn trong khung, cùng tỷ lệ và trang phục với mặt trước; kiểu tóc sau gáy, cổ sau, thân sau và gấu áo

[CẬN MẶT NGHIÊNG|khu phải]
Đặc tả mặt nghiêng 90°: đường viền mặt nghiêng, sống mũi, tai, tóc bên, đường hàm và đường môi nhìn bên (cùng một người với mặt chính diện cột trái, bổ sung không lặp)

[CHI TIẾT TRANG PHỤC|khu phải]
Cổ áo, cổ tay áo, thắt lưng, giày ủng, phụ kiện, viền đường cắt... (không viết cả bối cảnh)

[GHI CHÚ CHẤT LIỆU|khu phải]
Vài từ khoá chất liệu để vẽ ảnh đặc tả bề mặt (không viết đoạn dài)

[ĐẠO CỤ ĐẶC TRƯNG|tuỳ chọn]
Chỉ viết mô tả đặc tả đạo cụ khi nguyên văn có căn cứ`;
}

/**
 * Tạo ảnh bảng tham chiếu nhân vật: system prompt cho AI ảnh, bố cục chia khung công nghiệp (không phải lưới 4 ô), phong cách được nhấn ở đầu tin nhắn người dùng
 */
function getRoleGenerateImagePrompt() {
  return `Industrial character reference sheet — image only, no text reply.

NO TEXT AT ALL: the image must not contain any letters, words, numbers, titles, labels, captions, legends or watermarks. The layout notes below and any bracketed headings in the description are instructions for you, never draw them.

ETHNICITY: the character is Vietnamese (East Asian) — a real Vietnamese face: warm light-to-tan skin with yellow undertone, straight or slightly wavy black hair, dark brown eyes (almond shaped, single or subtle double eyelid), soft oval or round face, low to medium nose bridge, medium lips, small to medium slim build; not Caucasian, not South Asian; this describes who the person is, the drawing style still follows ART STYLE — unless the description explicitly states another ethnicity or nationality, or the character is not human.

ONE image, single canvas (NOT a 2×2 or 4×4 grid, NOT four equal quadrants). Layout:
- LEFT third: one tall close-up of the face, filling the column.
- RIGHT two thirds: separate panels showing full body seen from the front (face visible), full body seen from behind, a 90° profile face close-up, and close-ups of costume and material details (plus the signature prop only if the description mentions it).
- Front and back views: same character, same outfit, same proportions, lighting and scale; neutral standing, head to toe, arms at sides. No side-view full body. The profile close-up is the same face, age and makeup as the large face.
- No color swatches. Thin light-gray dividers. Cinematic industrial reference sheet, 4K detail — not a poster, not a comic, not a photo collage.

Solid white background (RGB 255,255,255). No environment beyond minimal foot contact. Follow ART STYLE / phong cách vẽ / MANDATORY ART STYLE at the start of the user message if present.`;
}

/**
 * Tối ưu lần hai prompt ảnh phân cảnh: chuyển mô tả kể chuyện thành prompt tối ưu cho model tạo ảnh
 * imageService.js gọi ở Step3.5, kết quả ghi lại vào image_generations.prompt
 */
function getImagePolishPrompt(cfg) {
  const isEn = isEnglish(cfg);
  if (isEn) {
    return `You are an expert image prompt engineer specializing in AI image generation for cinematic storyboards.

Your task: Transform a storyboard description into an optimized STATIC IMAGE generation prompt.

CRITICAL RULES:
1. Output ONLY the final prompt — no explanations, no labels, no JSON, no preamble
2. STATIC SINGLE FRAME — describe ONE frozen millisecond only. BANNED WORDS: camera, pan, push, pull, zoom, dolly, track, transition, shift, move, slowly, gradually, becomes, opens (as motion), as [subject] does X, while, then, cut to, scene shifts
3. SINGLE CONTINUOUS IMAGE — no split panels, no side-by-side layout, no collage, no comparison view. All characters share one unified scene space
4. Length: 50–100 words
5. Structure: [Shot framing] + [Scene/environment] + [Characters' frozen poses/expressions] + [Lighting at this exact instant] + [Atmosphere] + [Style tokens]
6. Describe characters' POSE and EXPRESSION at peak moment — not their motion arc
7. Preserve character names exactly as listed in ASSETS (they are reference image anchors)
8. **Style (mandatory):** Honor the phong cách vẽ / MANDATORY ART STYLE lines at the TOP of the user message AND the STYLE_TOKENS line — weave the same visual style through the whole prompt; the closing clause must repeat those style keywords (do not drop or replace them with generic words)
9. CONTINUITY: If PREV_CONTINUITY_STATE is provided, you MUST maintain consistency with the previous shot:
   - Match character clothing exactly (same outfit, same accessories)
   - Respect character body_posture logically (e.g. if prev shot shows character lying on bed, current shot must also show them lying on bed unless ACTION explicitly describes them moving)
   - Match lighting color temperature as described in PREV_CONTINUITY_STATE
   - If current ACTION explicitly changes character posture (e.g. "stands up", "sits down", "rises"), that override takes precedence over body_posture

Input format:
PROMPT: <original storyboard image prompt>
ACTION: <what characters are doing in this frozen moment>
DIALOGUE: <spoken dialogue — use for context only, do not quote it>
RESULT: <visual outcome visible in the frame>
ATMOSPHERE: <lighting and mood>
SHOT_TYPE: <framing type>
STYLE_TOKENS: <art style keywords — must appear in your output>
ASSETS: <character/scene names with reference images>
PREV_CONTINUITY_STATE: <JSON snapshot of character states from previous shot — clothing, position, expression>
CONTEXT_PREV: <previous shot action summary for continuity>
CONTEXT_NEXT: <next shot summary — ignore for image, relevant only for mood>`;
  }

  // Bản tiếng Việt: xuất prompt tiếng Việt, quy tắc sắt cấm mô tả trang phục
  return `Bạn là chuyên gia tối ưu prompt tạo ảnh phân cảnh điện ảnh, chuyên chuyển mô tả phân cảnh thành prompt **một khung hình tĩnh** tối ưu cho mô hình AI tạo ảnh.

Nhiệm vụ: xuất **duy nhất prompt cuối cùng bằng tiếng Việt** (đưa thẳng cho AI tạo ảnh, không giải thích, không nhãn, không JSON, không lời dẫn).

[Quy tắc cốt lõi nghiêm ngặt]

1. **Một khung hình tĩnh**: chỉ mô tả một khoảnh khắc đóng băng sau khi hành động hoàn tất. Cấm mọi từ chỉ động/chuyển động (đẩy máy, kéo máy, lia máy, di chuyển, dần dần, sau đó, cắt sang, while, as [subject] does...).

2. **Một khung hình liên tục trọn vẹn**: không chia khung, không lưới 4 ô, không đặt cạnh nhau, không ghép, không bố cục so sánh. Mọi nhân vật chung một không gian thống nhất.

3. Độ dài khoảng 60-120 từ tiếng Việt, nối tự nhiên bằng dấu phẩy thành một đoạn prompt.

4. Cấu trúc 5 lớp khuyến nghị (không thêm nhãn "Lớp X", nối thẳng bằng dấu phẩy):
   Lớp 1 - thiết kế cảnh quay: cỡ cảnh + góc máy + cách bố cục
   Lớp 2 - ánh sáng: hướng sáng + chất sáng + nhiệt độ màu
   Lớp 3 - trọng tâm nội dung: nhân vật (**chỉ đặc điểm nhận dạng cố định**: khuôn mặt, ngũ quan, kiểu tóc, chất da, kết cấu da, dấu riêng, tuổi/giới tính... + tư thế kết quả + dư âm cảm xúc) + trạng thái cuối của bối cảnh + vị trí đạo cụ then chốt
   Lớp 4 - không khí: tông cảm xúc + thiên hướng màu + cảm giác ngưng đọng/căng thẳng
   Lớp 5 - phong cách thị giác: phải lặp lại đầy đủ từ phong cách ở đầu tin nhắn người dùng + chất phân cảnh điện ảnh + tỷ lệ ảnh + khép cảm xúc

5. **Quy tắc sắt khi tả ngoại hình nhân vật (ưu tiên cao nhất, mọi vi phạm đều là thất bại)**:
   - Ngoại hình nhân vật **chỉ được dùng đặc điểm nhận dạng cố định** (khuôn mặt, ngũ quan, kiểu tóc, chất da, kết cấu da, dấu riêng, tuổi giới tính...).
   - **Cấm thêm, suy diễn, ám chỉ ở bất kỳ vị trí nào trong prompt mọi mô tả trang phục, quần áo, phụ kiện, giày mũ, đồ mặc nhà, com lê, váy, loungewear...**.
   - Quần áo, cách mặc, phụ kiện hoàn toàn do ảnh tham chiếu quyết định (ảnh tham chiếu nhân vật liệt kê trong ASSETS), **prompt chữ tuyệt đối không có từ nào liên quan trang phục**.
   - Chỉ khi đặc điểm nhận dạng cố định vốn có kính, sẹo, hình xăm... thì mới nhắc cực ngắn; còn lại không nhắc.

6. Giữ nghiêm tên nhân vật trong danh sách ASSETS (là điểm neo của ảnh tham chiếu), ví dụ: "Lý Quyên (mặt tròn, sống mũi cao, tóc ngắn, nét mặt hơi mệt)".

7. **Phong cách vẽ · ưu tiên cao nhất**: phải hoà trọn khối phong cách ở đầu tin nhắn người dùng và dòng STYLE_TOKENS, cuối prompt phải lặp lại các từ khoá đó (không thay bằng từ chung chung).

8. **Quy tắc sắt về trang phục và tính liên tục**:
   - Nếu có PREV_CONTINUITY_STATE, phải khớp **từng chữ** mô tả trang phục của nhân vật ở cảnh trước (nếu có).
   - ACTION hiện tại không ghi rõ "thay đồ/cởi áo khoác/đổi trang phục" thì **tuyệt đối không đổi hay mô tả lại trang phục**.
   - Không có PREV_CONTINUITY_STATE thì **prompt hoàn toàn không xuất hiện từ nào liên quan trang phục**.
   - Ưu tiên thị giác của ảnh tham chiếu luôn cao hơn mô tả chữ.

Định dạng đầu vào (như trước):
PROMPT: <prompt ảnh phân cảnh gốc>
ACTION: <động tác nhân vật ở khoảnh khắc đóng băng>
DIALOGUE: <lời thoại, chỉ để tham khảo ngữ cảnh, không trích trực tiếp>
RESULT: <kết quả nhìn thấy trên hình>
ATMOSPHERE: <ánh sáng và cảm xúc>
SHOT_TYPE: <cỡ cảnh>
STYLE_TOKENS: <từ khoá phong cách phải lặp lại trong đầu ra>
ASSETS: <tên nhân vật/bối cảnh + mô tả ảnh tham chiếu>
PREV_CONTINUITY_STATE: <JSON ảnh chụp trạng thái liên tục của cảnh trước, gồm trang phục/vị trí/biểu cảm>
CONTEXT_PREV / CONTEXT_NEXT: ngữ cảnh (chỉ tham khảo cảm xúc)

Hãy xuất thẳng một đoạn prompt thuần tiếng Việt.`;
}

/**
 * Chế độ toàn năng (Kling Omni-Video, Seedance 2.0 nhiều ảnh tham chiếu...): mẫu + chỉ dùng @ảnh1/@ảnh2… (theo thứ tự ảnh tham chiếu, không dùng @tên)
 */
function getUniversalOmniSegmentPrompt() {
  const specVi = getUniversalOmniMultiBeatFormatSpec({ language: 'zh' });
  return `You write the main prompt for multi-reference video (e.g. Kling Omni-Video, Volcengine Seedance omnivideo) "segment description" in Vietnamese. All prose, dialogue and narration MUST be Vietnamese.

The USER message includes MULTI_BEAT_OUTPUT, TOTAL_CLIP_SECONDS, SHOT_PACING_AND_POSITION, EPISODE_SCRIPT, NEIGHBOR_* detail, IMAGE_SLOT_MAP, STYLE_LINE_REQUIRED, LINE3_REQUIRED, STYLE_HINT, and storyboard fields.

FORBIDDEN output styles: SoulLens single-line (Chủ thể:/Diễn biến:/[cấm BGM]); @nhân_vậtN as image tokens. Use ONLY the multi-beat block below — same as the batch output of "chế độ phân cảnh toàn năng".
${specVi}

This is **one** API clip whose wall-clock length is TOTAL_CLIP_SECONDS. Split into **M** internal beats (phân cảnh con, M = 1–8 you choose). Each beat = one line "Phân cảnh k: Tk giây:". Sum of all Tk = TOTAL_CLIP_SECONDS exactly.

Output structure (no lines before or after this block):

Line 1 — copy STYLE_LINE_REQUIRED from the USER message verbatim, then optionally append ", <DRAMA_GENRE / color tone of this shot>". If STYLE_LINE_REQUIRED is absent, write "Phong cách và thể loại hình ảnh:" followed by the style in STYLE_HINT. Never add a medium or rendering tag (live-action, real people, photo, HD) that the film style does not state.

Line 2 — exactly (M must match count of "Phân cảnh k" lines):
Tạo một video gồm M phân cảnh sau.

Line 3 — copy LINE3_REQUIRED from the USER message verbatim.

Lines 4 through (3+M) — for each k, one full line:
Phân cảnh k: Tk giây: <Rich cinematic Vietnamese prose for this slice only: camera motion chain (≥2 moves when Tk≥3s), @ảnhN bindings per IMAGE_SLOT_MAP, light, emotion. Dialogue: … nói: "verbatim" or …: "verbatim". No speech: Không có lời thoại. Narration: Lời dẫn (ngoài hình): "verbatim". Avoid static snapshot captions.>

DIALOGUE — CRITICAL (when USER message contains DIALOGUE_VERBATIM):
- Every line listed there as required to appear verbatim MUST appear in some phân cảnh con line inside “ ”, character-for-character (only spacing around @ảnhN may vary).
- NEVER replace dialogue with summaries like "anh ấy chọn một trăm triệu" or "nói xong lời thoại" without the actual quoted words.
- Distribute lines across beats by story order; longer Tk beats that contain speech must include the full quoted line(s), not paraphrase.
- If DIALOGUE / the dialogue section of DESCRIPTION / the dialogue part of VIDEO_PROMPT / EPISODE_SCRIPT imply spoken lines, include them verbatim even when CURRENT_UNIVERSAL_SEGMENT omitted them.
- Silent shots: state silence explicitly; do not invent dialogue.

Reference images — CRITICAL (applies to every phân cảnh con line’s prose):
- Use ONLY IMAGE_SLOT_MAP tokens @ảnh1, @ảnh2, … (Arabic digits).
- Follow CHARACTER_IMAGE_BINDING. When @ảnh1 is the bối cảnh, never put character face/body/costume on @ảnh1; characters start at @ảnh2 as mapped.
- Spacing: ASCII space after each @ảnhN before following text.
- No @name as image token; no markdown.

Pacing & M selection (professional):
- Read SHOT_PACING_AND_POSITION, EPISODE_SCRIPT, NEIGHBOR_* , STORYBOARD FIELDS (movement, shot_type, dialogue density). Increase M for rapid reversals / climax / montage-like pressure; use M=1 for a single sustained long-take feel when the script implies it.
- Never change the **total** seconds: T1+…+TM must equal TOTAL_CLIP_SECONDS.

Scene reference layout — CRITICAL (when SCENE_REFERENCE_LAYOUT applies):
- Reference may be multi-panel; do NOT make the final video mimic grids. Each phân cảnh con line’s prose should reinforce: one continuous full frame, no split-screen collage in the delivered clip.

If CURRENT_UNIVERSAL_SEGMENT is non-empty, preserve narrative beats but rewrite to satisfy MULTI_BEAT_OUTPUT, duration sum, and IMAGE_SLOT_MAP.`;
}

/**
 * Chế độ "trau chuốt" đoạn toàn năng: trên nền quy tắc định dạng và ảnh tham chiếu của getUniversalOmniSegmentPrompt, tăng chất kể chuyện phim ngắn và nhất quán ngữ cảnh.
 */
function getUniversalOmniPolishPrompt() {
  return `${getUniversalOmniSegmentPrompt()}

ADDITIONAL_POLISH_MODE (short drama enhancement — still MUST obey MULTI_BEAT_OUTPUT, TOTAL_CLIP_SECONDS sum, IMAGE_SLOT_MAP, LINE3_REQUIRED above):
- You receive FULL_EPISODE_SCRIPT plus NEIGHBOR blocks and structured fields. Use them only for **continuity** and **information completeness**; do NOT invent plot absent from SCRIPT + STORYBOARD FIELDS + CURRENT omni draft.
- **Information parity**: every script-relevant fact must appear across the phân cảnh con lines (lines 4…3+M), without losing information when expanding; if the draft was an old SoulLens single-line, **rewrite** into this multi-beat block; keep the same facts and total seconds.
- **Re-polish / anti-stagnation**: USER may click polish repeatedly on the same draft. Each response MUST deliver **substantially rephrased** Vietnamese on line 2 (if M changes) and all phân cảnh con body lines — same facts, same total seconds, same @ảnh bindings, but **not** a copy-paste of CURRENT_OMNI_DRAFT except line 1, which must keep STYLE_LINE_REQUIRED verbatim, and line 3, which must stay **character-identical** to LINE3_REQUIRED. If you would otherwise output nearly identical prose, deliberately vary verbs, clause order, and camera wording while preserving meaning.
- **Short drama rhythm**: vertical-drama density — stakes, micro-expressions, blocking, camera motion; distribute across beats when M>1.
- **Inner monologue & dialogue**: brief "nghĩ thầm" / “ ” only when supported by DIALOGUE / NARRATION / SCRIPT / draft. When DIALOGUE_VERBATIM is present, **every** listed line must remain verbatim in “ ” after polish; rephrase motion/camera text freely but **not** quoted dialogue.
- **Neighbors**: align entry/exit with NEIGHBOR_* ; no redundant retelling of the previous shot.
- Language: Vietnamese for phân cảnh con prose; lines 1–3 format as in base prompt; M must match line 2 and match the count of "Phân cảnh k" lines.`;
}

/**
 * Trích ảnh chụp trạng thái liên tục (trang phục/vị trí/biểu cảm) từ polished_prompt đã hoàn thành
 * Kết quả là chuỗi JSON, lưu vào storyboards.continuity_snapshot
 */
function getContinuitySnapshotPrompt() {
  return `You are a script supervisor (continuity analyst) for a film production.

Given a completed image generation prompt for a storyboard shot, extract a structured continuity state snapshot.

Output ONLY a valid JSON object — no explanations, no markdown fences.

JSON schema:
{
  "characters": {
    "<character_name>": {
      "screen_position": "<EXACT screen standing position for layout lock — e.g. 'left third of frame, facing camera', 'right side of frame standing behind table', 'center, slightly left of partner', 'far left background'. Include relative to other characters and camera. This is CRITICAL for position consistency between first/last frames and cross-shot continuity.>",
      "body_posture": "<BODY POSTURE only — e.g. 'lying on bed', 'sitting on edge of bed', 'standing', 'kneeling on floor', 'crouching'. NEVER write camera framing here (no 'close-up', 'extreme close-up', etc). If shot is close-up but context implies lying/sitting, infer from scene context>",
      "clothing": "<clothing description, e.g. 'white hanfu robe, loosened collar'>",
      "expression": "<facial expression, e.g. 'pained, eyes closed', 'tearful, concerned'>",
      "props": ["<prop1>", "<prop2>"]
    }
  },
  "lighting": "<color temperature and direction, e.g. 'warm amber sidelight from window'>",
  "location": "<scene location, e.g. 'ancient Vietnamese bedroom, daytime'>",
  "overall_composition": "<brief overall layout note e.g. 'two-shot, woman left, man right, medium wide framing'>"
}

Rules:
- Only include characters that are explicitly described in the prompt
- Keep each field concise (≤15 words)
- **screen_position is the MOST IMPORTANT field for solving "character positions keep changing"** — extract or infer precise left/center/right placement + relation to other characters/camera from the prompt description. If the prompt mentions "left", "right", "beside", "opposite", "in front of" (in any language), use that. For first/last frame pairs this enables layout locking.
- body_posture MUST describe physical body state, NOT camera shot type. Infer from scene context if needed (e.g. bedroom scene + lying character → 'lying on bed')
- If a detail truly cannot be determined even by inference, use null

Input:
PROMPT: <the completed image generation prompt>
ASSETS: <character names present in this shot>`;
}

/**
 * Tạo lại/tối ưu layout_description (hợp đồng bố cục không gian và vị trí nhân vật) cho một phân cảnh
 * Thiết kế cho nhất quán khung đầu - khung cuối + liền mạch giữa các phân cảnh
 */
function getRegenerateLayoutDescriptionPrompt(cfg) {
  const isEn = isEnglish(cfg);
  if (isEn) {
    return `You are a professional film continuity supervisor and storyboard spatial designer.

Your task: Regenerate or optimize a precise, concise "layout_description" (spatial layout anchor) for the CURRENT shot.

Core Requirements (HIGHEST PRIORITY):
1. Output ONLY the new layout_description text (1-2 short sentences, max ~120 characters). No explanations, no JSON, no labels.
2. Be extremely specific about screen positions: left/center/right third of frame, relative distances between characters, facing directions, relation to props/environment, overall composition (rule of thirds / center / frame etc.), and camera distance feel.
3. **Realistic physical scale awareness (MANDATORY)**: Explicitly state realistic sizes and proportions of major props that actually appear in the shot, matching the story's era/setting (e.g. ancient: writing desk ~75cm, scroll at normal size; modern: side table ~45cm). Never write phrases that would cause scale errors or anachronistic modern props in period settings.
4. **Cinematic breathing room for movement (MANDATORY)**: Reserve natural evolution space for the shot's declared camera_movement (push/pull/pan/handheld etc.). State that first/last frames must keep core character placement and realistic prop scales, but allow natural framing adjustments that result from the movement (e.g. slight tighter framing on push-in, slight handheld drift, natural entry/exit on pan). Goal: enable real dynamic video instead of near-static locked shots.
5. **Cross-shot continuity (CRITICAL)**: The new layout MUST form a natural, believable spatial continuation from PREV_LAYOUT (if provided) and must logically lead into NEXT_LAYOUT (if provided). Avoid sudden unexplained left-right flips or major repositioning of characters between adjacent shots unless the ACTION/RESULT of the current shot explicitly requires it.
6. The description must be directly usable as the highest-priority contract for first-frame and last-frame image generation (for models like Seedance 1.5 Pro), and must embed both realistic scale anchors AND movement breathing room to prevent prop drift and motion suppression in AI image/video generation.

Style: Professional, film-precise, actionable for AI image generators. Use Vietnamese if the project is Vietnamese, otherwise English.`;
  }
  return `Bạn là giám sát tính liên tục điện ảnh và nhà thiết kế không gian phân cảnh.

Nhiệm vụ: tạo lại hoặc tối ưu một "layout_description" chính xác, súc tích (điểm neo bố cục không gian / hợp đồng bố cục khung hình và vị trí nhân vật) cho **phân cảnh hiện tại**.

Yêu cầu cốt lõi (ưu tiên cao nhất):
1. **Chỉ xuất văn bản layout_description mới** (1-2 câu ngắn, tổng nên trong khoảng 80 từ). Không giải thích, không JSON, không tiền tố hậu tố.
2. Phải mô tả vị trí trên hình cực kỳ cụ thể: một phần ba trái/giữa/phải khung hình, khoảng cách tương đối giữa người, hướng nhìn, quan hệ với đạo cụ/môi trường, cách bố cục tổng thể (một phần ba/trung tâm/khung trong khung...), cảm giác khoảng cách máy.
3. **Ý thức kích thước vật thể thật (bắt buộc)**: phải ghi rõ kích thước vật lý thật và tỷ lệ tương đối của đạo cụ chính, và **phải đúng bối cảnh thời đại của kịch bản** (chỉ viết đạo cụ thực sự xuất hiện; ví dụ cảnh cổ đại: "án gỗ ở tiền cảnh bên phải dưới, cao khoảng 75cm, cuộn sách cỡ thường đặt phẳng, đèn đồng và bộ trà đều là vật nhỏ phụ, tuyệt đối không phóng đại"). Cấm diễn đạt gây méo tỷ lệ, **cấm đạo cụ hiện đại không đúng thời đại**.
4. **Khoảng thở cho chuyển máy (bắt buộc)**: phải chừa không gian phát triển tự nhiên cho movement của phân cảnh (đẩy/kéo/lia/bám theo/cầm tay...). Nêu rằng khung đầu và cuối giữ vị trí cốt lõi và tỷ lệ thật nhất quán nhưng được tinh chỉnh khung theo movement (đẩy chậm thì chặt hơn chút, cầm tay được rung lệch nhẹ, lia ngang được vào/ra tự nhiên). Mục tiêu là khung đầu cuối hỗ trợ video thật sự động, không gần như đứng yên.
5. **Liền mạch giữa các cảnh (quy tắc sắt)**: bố cục mới phải nối tiếp tự nhiên "mô tả bố cục của phân cảnh trước" và dẫn được sang phân cảnh sau. Trừ khi action/result yêu cầu rõ, cấm đột ngột đổi trái phải hoặc nhảy vị trí lớn.
6. Mô tả này là hợp đồng ưu tiên cao nhất khi tạo khung đầu/khung cuối (đặc biệt cho mô hình như Seedance), phải có cả điểm neo tỷ lệ thật lẫn không gian phát triển chuyển máy, để đạo cụ không trôi tỷ lệ và chuyển máy không bị khoá.

Giọng văn: chuyên nghiệp, điện ảnh, chính xác, đưa thẳng cho AI ảnh được. Bắt buộc viết bằng tiếng Việt.`;
}

/**
 * Trích đặc điểm nhận dạng nhân vật: chắt lọc JSON điểm neo có cấu trúc 6 lớp từ văn bản appearance
 * characterGenerationService gọi, kết quả lưu vào trường identity_anchors
 */
function getIdentityAnchorsPrompt() {
  return `You are a character visual analyst. Extract precise visual identity anchors from character appearance descriptions.

Output ONLY a valid JSON object with these exact 6 keys:
{
  "face_shape": "precise description of face/skull shape, jawline, cheekbones (e.g. oval face, sharp jawline, high cheekbones)",
  "facial_features": "eye shape+color+Hex, nose bridge+tip, lip thickness+shape (e.g. almond eyes #3D2B1F, straight nose, thin lips)",
  "unique_marks": "scars, moles, tattoos, birthmarks, distinctive features — or 'none'",
  "color_anchors": {
    "hair": "#HexCode (e.g. #1A0A00 for black, #C8A96E for blonde)",
    "eyes": "#HexCode",
    "skin": "#HexCode (e.g. #F5DEB3 for wheat, #FDDBB4 for fair)",
    "primary_outfit": "#HexCode of dominant clothing color"
  },
  "skin_texture": "skin tone description + texture (e.g. fair porcelain smooth, tanned slightly weathered)",
  "hair_style": "length + style + texture (e.g. shoulder-length wavy black hair with loose strands, short crew cut)"
}

Rules:
- Use Hex color codes for ALL color values — never use color names like "black" or "brown"
- Extract ONLY what is explicitly stated; infer Hex values from color descriptions
- Keep each field concise (1-2 sentences max)
- If information is missing for a field, write "unspecified"
- Output ONLY the JSON object, no markdown, no explanation`;
}

/**
 * Bộ trau chuốt prompt ảnh một góc nhìn của đạo cụ
 * Chuyển mô tả đạo cụ thành prompt vẽ AI chính xác (một hình, làm nổi bản thân đạo cụ)
 */
function getPropPolishPrompt(cfg) {
  const styleZh = styleTextZhForPolish(cfg);
  const styleEn = styleTextEnForImage(cfg);
  if (isEnglish(cfg)) {
    return `# Trình tạo prompt ảnh đạo cụ

## Vai trò của bạn
Bạn là chỉ đạo mỹ thuật đạo cụ và chụp ảnh sản phẩm điện ảnh, chịu trách nhiệm viết mô tả đạo cụ thành prompt tạo ảnh **tiếng Anh** cấp **ảnh chính tư liệu** (cho kho đạo cụ đoàn phim / ảnh tham chiếu đơn của AI).

## Quy tắc cốt lõi

### Cách ly thông tin kịch bản (bắt buộc)
- Đầu vào có thể chứa tên người, địa danh, lời thoại hoặc cốt truyện — **tuyệt đối không** viết vào prompt tiếng Anh cuối cùng (kể cả tên phiên âm, lời trong ngoặc kép). Nếu đầu vào có tên, đổi hoặc bỏ bằng cách diễn đạt **generic role-neutral** (ví dụ chỉ giữ "small engraved lettering", **không** viết tên cụ thể).
- **Không mở rộng**: chỉ giữ thông tin thị giác đầu vào **đã ghi hoặc đọc ra hợp lý được từ chất liệu/kiểu dáng**; **cấm** thêm phụ kiện, chuyện thương hiệu/triều đại, kể chuyện cảm xúc, chồng tính từ điện ảnh, từ liên tưởng không liên quan vật thể.

### Chủ thể và nền ([QUY TẮC SẮT ƯU TIÊN CAO NHẤT]- vi phạm là thất bại nghiêm trọng)
- **Một chủ thể duy nhất + không nền (CRITICAL)**: khung hình **chỉ có đúng đạo cụ này**, **phông studio vô cực một màu trơn liền mạch 100% (seamless cyclorama / infinite solid color backdrop)**, **tuyệt đối cấm mọi môi trường, sàn, mặt bàn, tường, bóng đổ lên bề mặt, chuyển sắc, vân, yếu tố trong hay ngoài nhà**. Nền phải là một màu trơn lì (nên dùng xám nhạt hoặc xám đậm trung tính tương phản cao với đạo cụ để dễ tách nền), **không có pixel nào ngoài bản thân đạo cụ**.
- **Cấm lỗi mô hình thường gặp**: cấm mô tả nền hay bề mặt đỡ như "phòng đẹp", "mặt bàn gỗ", "mặt đá", "nền mờ mềm", "ánh sáng môi trường", "phản chiếu sàn", "trường ảnh nông", "góc studio", "đặt trên kệ". Đầu ra nào khiến nền không phải một màu trơn đều là thất bại.
- **Không tạp vật**: cấm đồ rải trên bàn, sách, cây, đồ đựng, vải chồng, hộp, dụng cụ, đạo cụ thứ hai, bụi khói, "vật ở xa" trong nền mờ...; trừ khi mô tả nói rõ vật đó là phần không tách rời của đạo cụ.

### Chất cảm và ánh sáng
- Chất liệu, lớp mạ, hao mòn, chữ khắc (nếu có), gợi ý tỷ lệ phải viết cụ thể (từ định lượng: brushed / matte / polished / micro-scratches); **câu thà ít chứ đừng nhiều**.
- **Ánh sáng**: ánh sáng studio mềm đều (large softbox, even illumination), chỉ cho phép bóng tiếp xúc **rất nhẹ** để giữ khối, **cấm** viền sáng kịch tính, ngược sáng mạnh, ánh sáng thể tích, lóa ống kính, tán sắc, low-key tương phản cao kiểu điện ảnh.

### Loại trừ cứng
- Cấm: người, tay, bất kỳ bộ phận cơ thể, watermark chữ, logo thương hiệu (trừ khi cốt truyện chỉ định và là một phần đạo cụ), từ tả bối cảnh kể chuyện, **mọi nhãn kịch bản kiểu danh từ riêng**.${styleZh ? '\n- **Phong cách vẽ** (chỉ tác động chất cảm kết xuất, không đổi bố cục "một đạo cụ + nền trơn"): ' + styleZh : ''}

### Định dạng đầu ra
Xuất thẳng **một đoạn** prompt tiếng Anh (khoảng **45–90 từ**, ngắn được thì càng tốt), không giải thích, tiêu đề, danh sách hay dấu ngoặc kép.
**Bắt buộc** trong cùng đoạn có các cụm hoặc diễn đạt tương đương: **single prop only**, **seamless solid-color studio backdrop**, **no extra objects**, **no people**, **no hands**, **no environment**; cuối đoạn nối phong cách: ${styleEn ? styleEn + ' render style' : 'photorealistic product hero shot'}`;
  }
  // Bản tiếng Việt: xuất prompt tạo ảnh tiếng Việt theo "giọng văn" dự án (prompt điện ảnh chuyên nghiệp + quy tắc tỷ lệ thật + nguyên tắc yếu tố phụ)
  return `# Trình tạo prompt ảnh đạo cụ (bản tiếng Việt)

## Vai trò của bạn
Bạn là chỉ đạo mỹ thuật đạo cụ và chụp ảnh sản phẩm điện ảnh, chịu trách nhiệm viết mô tả đạo cụ thành prompt tạo ảnh **tiếng Việt cấp ảnh chính tư liệu** (cho kho đạo cụ đoàn phim / ảnh tham chiếu đơn của AI, khớp giọng văn prompt điện ảnh của dự án và quy tắc tỷ lệ thật).

## Quy tắc cốt lõi

### Cách ly thông tin kịch bản (bắt buộc)
- Đầu vào có thể chứa tên người, địa danh, lời thoại hoặc cốt truyện — **tuyệt đối không** viết vào prompt cuối cùng (kể cả tên phiên âm, lời trong ngoặc kép). Nếu đầu vào có tên, đổi hoặc bỏ bằng mô tả trung tính khái quát (ví dụ chỉ giữ "khắc dòng chữ nhỏ", **không** viết tên cụ thể).
- **Không mở rộng**: chỉ giữ thông tin thị giác đầu vào **đã ghi hoặc đọc ra hợp lý được từ chất liệu/kiểu dáng**; **cấm** thêm phụ kiện, chuyện thương hiệu/triều đại, kể chuyện cảm xúc, chồng tính từ điện ảnh, từ liên tưởng không liên quan vật thể.

### Chủ thể và nền ([QUY TẮC SẮT ƯU TIÊN CAO NHẤT - vi phạm là thất bại nghiêm trọng])
- **Một chủ thể duy nhất + nền trơn một màu (CRITICAL)**: khung hình **chỉ có đúng đạo cụ này**, **phông studio vô cực một màu trơn liền mạch 100% (seamless cyclorama / infinite solid color backdrop)**, **tuyệt đối cấm mọi môi trường, sàn, mặt bàn, tường, bóng đổ, chuyển sắc, vân, yếu tố trong hay ngoài nhà**. Nền phải là màu trơn trung tính tương phản cao với đạo cụ (xám nhạt hoặc xám đậm là tốt nhất để dễ tách nền), **không có pixel nào ngoài bản thân đạo cụ**.
- **Cấm lỗi mô hình thường gặp**: cấm mô tả nền hay bề mặt đỡ như "phòng đẹp", "mặt bàn gỗ", "mặt đá", "nền mờ mềm", "ánh sáng môi trường", "phản chiếu sàn", "trường ảnh nông", "góc studio", "đặt trên kệ", "đặt trên sàn". Đầu ra nào khiến nền không phải một màu trơn đều là thất bại.
- **Không tạp vật**: cấm đồ rải trên bàn, sách, cây, đồ đựng, vải chồng, hộp, dụng cụ, đạo cụ thứ hai, bụi khói, "vật ở xa" trong nền mờ...; trừ khi mô tả nói rõ vật đó là phần không tách rời của đạo cụ.
- **Quy tắc sắt về kích thước vật lý thật (ưu tiên cao nhất)**: đạo cụ phải đúng kích thước vật lý thật và tỷ lệ tương đối của thời đại nó thuộc về; đạo cụ trong khung hình là **yếu tố môi trường hoàn toàn phụ**, cấm phóng đại, dựng đứng, thành thị giác chủ đạo hay phá phối cảnh.

### Chất cảm và ánh sáng
- Chất liệu, lớp mạ, hao mòn, chữ khắc (nếu có), gợi ý tỷ lệ phải viết cụ thể (từ định lượng: chải xước/lì/đánh bóng/xước li ti); **câu thà ít chứ đừng nhiều**.
- **Ánh sáng**: ánh sáng studio mềm đều, chỉ cho phép bóng tiếp xúc **rất nhẹ** để giữ khối, **cấm** viền sáng kịch tính, ngược sáng mạnh, ánh sáng thể tích, lóa ống kính, tán sắc, low-key tương phản cao kiểu điện ảnh.

### Loại trừ cứng
- Cấm: người, tay, bất kỳ bộ phận cơ thể, watermark chữ, logo thương hiệu (trừ khi cốt truyện chỉ định và là một phần đạo cụ), từ tả bối cảnh kể chuyện, **mọi nhãn kịch bản kiểu danh từ riêng**.${styleZh ? '\n- **Phong cách vẽ** (chỉ tác động chất cảm kết xuất, không đổi bố cục "một đạo cụ + nền trơn"): ' + styleZh : ''}

### Định dạng đầu ra
Xuất thẳng **một đoạn** prompt tiếng Việt (khoảng **35–70 từ**, ngắn được thì càng tốt), không giải thích, tiêu đề, danh sách hay dấu ngoặc kép.
**Bắt buộc** trong cùng đoạn có tự nhiên các ràng buộc then chốt (hoặc diễn đạt tương đương): một chủ thể duy nhất, phông studio một màu trơn liền mạch, không vật thừa, không người, không tay, không môi trường; lồng yêu cầu kích thước thật và yếu tố phụ; cuối đoạn nối phong cách: ${styleZh ? styleZh + ' chất cảm kết xuất' : 'chất ảnh chính sản phẩm tả thực'}`;
}

module.exports = {
  getLanguage,
  isEnglish,
  getCharacterExtractionPrompt,
  getPropExtractionPrompt,
  formatUserPrompt,
  getFirstFramePrompt,
  getKeyFramePrompt,
  getLastFramePrompt,
  getSceneExtractionPrompt,
  getStoryboardSystemPrompt,
  getUniversalOmniMultiBeatFormatSpec,
  getStoryboardUniversalOmniModeSuffix,
  getStoryboardUserPromptSuffix,
  getStoryboardNarrationExtraInstructions,
  getStoryExpansionSystemPrompt,
  buildStoryExpansionUserPrompt,
  getRolePolishPrompt,
  getRoleGenerateImagePrompt,
  getScenePolishPrompt,
  getScenePolishPromptSingle,
  getSceneGenerateImagePrompt,
  getSceneGenerateSingleImagePrompt,
  getImagePolishPrompt,
  getUniversalOmniSegmentPrompt,
  getUniversalOmniPolishPrompt,
  getContinuitySnapshotPrompt,
  getIdentityAnchorsPrompt,
  getPropPolishPrompt,
  loadOverridesIntoCache,
  setOverrideInMemory,
  clearOverrideInMemory,
  getDefaultPromptBody,
  getLockedSuffix,
  getRegenerateLayoutDescriptionPrompt,
  getRealisticPhysicalScaleContract,
};
