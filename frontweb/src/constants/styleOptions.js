/** Phong cách tuỳ chỉnh: dramas.style là định danh ngắn cố định, mô tả đầy đủ ghi ở metadata.style_prompt_* */
export const CUSTOM_STYLE_VALUE = 'custom'

/** Tuỳ chọn phong cách hình ảnh - dữ liệu cấu hình tĩnh */
export const generationStyleOptions = [
  {
    label: 'Tả thực / Điện ảnh',
    options: [
      { label: 'Tả thực',    value: 'realistic',
        prompt:   'Phong cách nhiếp ảnh siêu thực, chi tiết 8K siêu nét, ánh sáng tự nhiên chuẩn xác, kết cấu da thật, chất lượng máy quay chuyên nghiệp, cảm giác ảnh gốc RAW, độ sắc nét cực cao, lỗ chân lông trên khuôn mặt rõ ràng',
        promptEn: 'photorealistic, ultra-detailed, 8k uhd, sharp focus, natural lighting, real skin texture, hyperrealism, professional photography, RAW photo',
        color: 'linear-gradient(135deg,#c9a87c,#7c5e3c)', thumb: '/style-thumbs/realistic.jpg' },
      { label: 'Chất điện ảnh',  value: 'cinematic',
        prompt:   'Khung hình bom tấn điện ảnh, hiệu ứng nén của ống kính anamorphic, hạt phim, đánh sáng kịch tính kiểu Rembrandt, xoá phông độ sâu trường ảnh nông, chỉnh màu chuyên nghiệp, bố cục sử thi, thẩm mỹ phim 35mm, tỉ lệ màn ảnh rộng',
        promptEn: 'cinematic movie still, anamorphic lens, film grain, dramatic rembrandt lighting, shallow depth of field, color graded, epic composition, professional cinematography, 35mm film, widescreen',
        color: 'linear-gradient(135deg,#1a1a2e,#c9aa71)', thumb: '/style-thumbs/cinematic.jpg' },
      { label: 'Phim tài liệu',  value: 'documentary',
        prompt:   'Phong cách quay phim tài liệu, ánh sáng tự nhiên sẵn có, khoảnh khắc chân thực bắt được, rung nhẹ của máy quay cầm tay, thẩm mỹ ảnh báo chí, chất thô chân thật, phim nhiều hạt, trạng thái tự nhiên không dàn dựng',
        promptEn: 'documentary photography style, natural available light, candid authentic moment, handheld camera look, photojournalism, raw gritty realism, grain texture, unposed',
        color: 'linear-gradient(135deg,#4a6741,#8fbc8f)', thumb: '/style-thumbs/documentary.jpg' },
      { label: 'Phim noir', value: 'noir',
        prompt:   'Phong cách phim noir, đen trắng tương phản cao, sáng tối tạc khối mạnh, vệt sáng hắt qua rèm lá, không khí phim trinh thám thập niên 1940, khí chất bí ẩn hồi hộp, khói mù và phố đêm mưa',
        promptEn: 'film noir, dramatic high-contrast black and white, hard chiaroscuro shadows, venetian blind light patterns, moody 1940s detective aesthetic, mystery atmosphere, smoke and rain',
        color: 'linear-gradient(135deg,#1a1a1a,#666)',    thumb: '/style-thumbs/noir.jpg' },
      { label: 'Phim cũ hoài cổ', value: 'retro film',
        prompt:   'Thẩm mỹ ảnh phim hoài cổ, hệ màu Kodak, hiệu ứng lọt sáng và quầng sáng, hạt phim 35mm đậm, màu ấm phai, giả lập chất phim, không khí hoài niệm, hơi dư sáng',
        promptEn: 'vintage retro film photography, kodachrome color palette, light leaks, heavy 35mm grain, faded warm tones, analog film aesthetics, nostalgic atmosphere, slightly overexposed',
        color: 'linear-gradient(135deg,#d4a373,#8b6914)', thumb: '/style-thumbs/retro.jpg' },
      { label: 'Kinh dị',    value: 'horror',
        prompt:   'Dựng không khí kinh dị, cảm xúc u ám đè nén, sương mù dày đặc, bóng đổ sâu kịch tính, ánh sáng lạnh quái dị, bố cục gây bất an, điểm xuyết yếu tố gothic, bảng màu tối khử bão hoà, căng thẳng hồi hộp tâm lý',
        promptEn: 'horror atmosphere, dark ominous mood, dense atmospheric fog, deep dramatic shadows, eerie cold lighting, unsettling composition, gothic elements, desaturated dark palette, psychological tension',
        color: 'linear-gradient(135deg,#1a0a0a,#7b1111)', thumb: '/style-thumbs/horror.jpg' },
    ]
  },
  {
    label: 'Anime / Hoạt hình',
    options: [
      { label: 'Anime Nhật Bản', value: 'anime style',
        prompt:   'Phong cách anime Nhật Bản, tô cel tinh xảo, nét viền đen rõ, phối màu rực bão hoà cao, thiết kế nhân vật giàu biểu cảm, chất lượng cấp xưởng phim hoạt hình, ảnh hưởng thẩm mỹ manga, minh hoạ kiểu keyframe',
        promptEn: 'anime style, Japanese animation, clean cel shading, precise black linework, vibrant saturated colors, expressive character design, studio quality, manga influence, key visual illustration',
        color: 'linear-gradient(135deg,#ff9fd2,#a97cdb)', thumb: '/style-thumbs/anime.jpg' },
      { label: 'Truyện tranh Âu Mỹ', value: 'comic style',
        prompt:   'Phong cách truyện tranh Âu Mỹ, nét mực đậm thô, kết cấu chấm halftone, bố cục hành động đầy động lực, mảng màu phẳng rực rỡ, thẩm mỹ minh hoạ siêu anh hùng, hiệu ứng khung tranh lên mực',
        promptEn: 'western comic book style, bold ink linework, halftone dot texture, dynamic action composition, flat vibrant colors, superhero illustration aesthetic, inked and colored panels',
        color: 'linear-gradient(135deg,#4169e1,#ff6b47)', thumb: '/style-thumbs/comic.jpg' },
      { label: 'Hoạt hoạ',    value: 'cartoon',
        prompt:   'Phong cách minh hoạ hoạt hoạ, viền đậm đơn giản, mảng màu phẳng thuần, biểu cảm và động tác cường điệu, thiết kế vui tươi thân thiện, kiểu phim hoạt hình Âu Mỹ, chất vector sạch',
        promptEn: 'cartoon illustration, simple bold outlines, flat solid colors, exaggerated expressive features, playful friendly design, western animation style, clean vector-like quality',
        color: 'linear-gradient(135deg,#ffd700,#ff6b6b)', thumb: '/style-thumbs/cartoon.jpg' },
      { label: 'Hoạt hình 2D', value: '2d animation',
        prompt:   'Phong cách hoạt hình 2D, khung hình hoạt hoạ mượt, thiết kế phẳng sạch, đường viền đậm, màu rực bão hoà, chất lượng cấp phim hoạt hình dài, thẩm mỹ minh hoạ keyframe',
        promptEn: '2D animation style, smooth animated frame, clean flat design, bold outlines, vibrant colors, animated feature film quality, keyframe illustration',
        color: 'linear-gradient(135deg,#43e97b,#38f9d7)', thumb: '/style-thumbs/2d-animation.jpg' },
      { label: 'Bán tả thực 2D', value: 'realistic anime',
        prompt:   'Phong cách bán tả thực hai chiều, tỉ lệ nhân vật anime và ngũ quan tinh tế, chi tiết da và tóc chân thật, kết hợp tô cel mịn và tả thực mềm, ánh sáng khối và phản xạ môi trường cấp điện ảnh, cảnh đô thị hiện đại hoặc nội thất thật, bố cục đậm chất ống kính và độ sâu trường ảnh nông, giữ đường nét 2D rõ ràng đồng thời có chất liệu cấp phim truyền hình, khí chất poster quảng bá chất lượng cao của anime Nhật và Trung',
        promptEn: 'realistic anime style, anime character proportions with refined facial features, realistic skin texture and detailed hair strands, hybrid cel shading and soft semi-realistic rendering, cinematic volumetric lighting and environment reflections, modern urban or interior real-world setting, cinematic composition with shallow depth of field, keep clean anime linework while preserving film-grade material realism, high-end Japanese and Chinese anime promotional visual aesthetic',
        color: 'linear-gradient(135deg,#7c83fd,#2dd4bf)', thumb: '/style-thumbs/realisticanime.png' },
      { label: '3D đô thị', value: 'urban 3d',
        prompt:   'Phong cách 3D đô thị, phố nhà chọc trời và tường kính hiện đại, kết cấu thép bê tông và phản quang kim loại, vật liệu PBR và chiếu sáng toàn cục dịu, phản xạ bầu trời và kiến trúc, xe và người mờ nhẹ theo độ sâu, render 3D sạch thiên tả thực, khí chất thường thấy ở phim đô thị và quảng cáo CG, occlusion môi trường chi tiết cao và chút sương khối',
        promptEn: 'urban contemporary 3D CGI, modern skyscrapers and glass curtain wall streetscape, steel concrete architecture with subtle metal reflections, PBR materials soft global illumination sky and building reflections, gentle depth of field for traffic and pedestrian silhouettes, clean semi-realistic 3D render Chinese urban drama and commercial CG aesthetic, high detail ambient occlusion light atmospheric haze',
        color: 'linear-gradient(135deg,#1e3a5f,#38bdf8)', thumb: '/style-thumbs/3d-render.jpg' },
    ]
  },
  {
    label: 'Phong cách Trung Hoa',
    options: [
      { label: 'Thuỷ mặc quốc hoạ', value: 'ink wash',
        prompt:   'Phong cách tranh thuỷ mặc truyền thống Trung Hoa, kỹ pháp hắt mực tả ý, mực đơn sắc loang, nét bút lông tre, bố cục tối giản chừa trắng, chất giấy xuyến, không khí mây mù thơ mộng, kết hợp công bút và tả ý',
        promptEn: 'traditional Chinese ink wash painting, sumi-e style, monochrome brushwork, bamboo brush strokes, minimalist composition, generous negative space, xuan paper texture, poetic misty atmosphere, guohua style',
        color: 'linear-gradient(135deg,#e8e0d5,#8b7355)', thumb: '/style-thumbs/ink-wash.jpg' },
      { label: 'Phong cách Trung Quốc',  value: 'chinese style',
        prompt:   'Mỹ học truyền thống Trung Hoa, Hán phục tinh xảo, đồ sơn son thếp vàng, hoa văn thêu công phu, yếu tố thiết kế thời Minh Thanh, kiến trúc cổ và đình đài lầu các, ý cảnh sâu xa',
        promptEn: 'Chinese traditional aesthetics, elegant hanfu costumes, red lacquer and gold ornaments, intricate embroidered patterns, Ming-Qing dynasty design elements, classical architecture, atmospheric depth',
        color: 'linear-gradient(135deg,#c0392b,#8b0000)', thumb: '/style-thumbs/chinese.jpg' },
      { label: 'Cổ trang',    value: 'historical',
        prompt:   'Phong cách phim cổ trang lịch sử Trung Quốc, mỹ học điện ảnh thời Đường Tống, Hán phục tay rộng bay bổng, cung điện hoàng gia, cảnh quan vườn cổ, chỉnh màu ấm đậm, chất phim đầu tư lớn',
        promptEn: 'Chinese historical drama, ancient China setting, Tang-Song dynasty cinematic aesthetic, flowing traditional hanfu robes, imperial palace architecture, classical garden, rich warm color grading, high production value',
        color: 'linear-gradient(135deg,#d4af37,#8b5e14)', thumb: '/style-thumbs/historical.jpg' },
      { label: 'Võ hiệp',    value: 'wuxia',
        prompt:   'Phong cách võ hiệp sử thi, bối cảnh sơn hà Trung Hoa cổ đại, áo bào lụa tung bay, sơn thuỷ mây mù, thế đấu kiếm kịch tính, ảnh hưởng không khí thuỷ mặc loang, mỹ học anh hùng kiếm khách, bố cục điện ảnh khổ rộng sử thi, không khí hồi hộp khói và ánh sáng đan xen',
        promptEn: 'wuxia martial arts epic, ancient China, flowing silk robes in dynamic motion, misty mountain landscape, dramatic sword fighting pose, atmospheric ink wash influence, hero and swordsman aesthetic, cinematic epic wide shot, moody fog and light rays',
        color: 'linear-gradient(135deg,#2c3e50,#3498db)', thumb: '/style-thumbs/wuxia.jpg' },
    ]
  },
  {
    label: 'Hoạt hình Trung Quốc / Ngôn tình',
    options: [
      { label: 'Cổ phong 2D', value: '2d gufeng',
        prompt:   'Minh hoạ cổ phong 2D, nét thanh và tô cel phẳng, phối màu nhã ít bão hoà, Hán phục và trâm cài tỉ mỉ, đình đài lầu các hoặc sơn thuỷ chừa trắng, khí chất bìa truyện mạng và thiết kế nhân vật phim hoạt hình, tranh số sạch không nhiễu',
        promptEn: 'Chinese 2D guofeng illustration, delicate linework and cel shading, soft muted elegant palette, detailed hanfu and hair ornaments, pavilion or misty landscape, web novel cover and donghua character art style, clean digital painting',
        color: 'linear-gradient(135deg,#e8dcc8,#9b7653)', thumb: '/style-thumbs/2d-gufeng.jpg' },
      { label: 'Tiên hiệp 3D', value: 'xianxia 3d',
        prompt:   'Render 3D tiên hiệp huyền ảo, không khí tiên cảnh, linh lực lưu quang và hạt phép thuật, tiên bào tay rộng và ngọc quan trâm tóc, biển mây núi lạ và cung khuyết, thẩm mỹ CG phim tiên hiệp và game, ánh sáng khối dịu và độ sâu trường ảnh',
        promptEn: 'Chinese xianxia fantasy 3D render, ethereal immortal realm, spiritual glow and spell particles, flowing immortal robes and jade hair crown, sea of clouds and celestial palace, Chinese fantasy drama and game CG aesthetic, soft volumetric light and depth of field',
        color: 'linear-gradient(135deg,#1a3a52,#7ec8e3)', thumb: '/style-thumbs/xianxia-3d.jpg' },
      { label: 'Cổ phong 3D', value: 'gufeng 3d',
        prompt:   'Nhân vật và cảnh 3D cổ phong tả thực, chất da tán xạ dưới bề mặt và vải lụa, chi tiết búi tóc cao và trâm bộ dao, cung điện vườn cảnh hoặc phố chợ, phục trang đạo cụ cấp phim cổ trang, chỉnh màu điện ảnh tông ấm, tinh xảo nhưng không quá hoạt hình',
        promptEn: 'Chinese historical 3D realistic character and scene, subsurface skin and silk fabric detail, elaborate hairpins and hanfu, palace garden or ancient street, costume drama level production design, warm cinematic color grading, refined semi-realistic 3D',
        color: 'linear-gradient(135deg,#5c4033,#c9a227)', thumb: '/style-thumbs/gufeng-3d.jpg' },
      { label: 'Trung Hoa cách tân', value: 'neo chinese guochao',
        prompt:   'Thị giác quốc trào tân Trung Hoa, hoa văn truyền thống và nét thư pháp hoà vào thiết kế phẳng hiện đại, màu tương phản bão hoà cao và điểm neon, mây lành rồng thuỷ mặc được hình học hoá, cảm giác poster minh hoạ, giới trẻ hợp thời và biểu tượng phương Đông',
        promptEn: 'neo-Chinese guochao graphic style, traditional patterns and brush strokes in modern flat design, bold saturated colors with neon accents, stylized clouds dragons ink geometry, poster illustration vibe, youthful street fashion meets oriental motifs',
        color: 'linear-gradient(135deg,#c41e3a,#1a1a2e)', thumb: '/style-thumbs/neo-chinese-guochao.jpg' },
      { label: 'Cổ phong hiện đại', value: 'neo gufeng',
        prompt:   'Minh hoạ tân cổ phong, trên ý cảnh cổ điển thiên trong trẻo tươi sáng, viền mềm và chuyển màu tinh tế, thường thấy ở đề tài ngôn tình và tiên hiệp, nhân vật đẹp biểu cảm tinh tế, nền thuỷ mặc mờ ảo nhưng không nặng nề, hợp bìa dọc',
        promptEn: 'neo guofeng illustration, classical mood with fresh bright tones, soft edges and smooth gradients, romance and xianxia novel aesthetic, delicate faces and expressive eyes, misty ink wash background, vertical cover art composition',
        color: 'linear-gradient(135deg,#f5e6d3,#b8860b)', thumb: '/style-thumbs/neo-gufeng.jpg' },
      { label: 'Truyện tranh ngôn tình đô thị', value: 'urban romance comic',
        prompt:   'Phong cách truyện tranh tình cảm đô thị hiện đại, tô màu trong sáng, phố xá văn phòng quán cà phê, nhân vật đẹp mắt to mũi môi giản lược, chia khung kiểu truyện cuộn, điểm sao hoặc đốm sáng lãng mạn, khí chất ngọt sủng thường thấy',
        promptEn: 'urban contemporary romance manhua style, bright clean coloring, office cafe city street backgrounds, pretty stylized faces big eyes, webcomic panel feel, sparkle and soft bokeh romantic lighting, sweet modern Chinese romance comic aesthetic',
        color: 'linear-gradient(135deg,#ffeef8,#a78bfa)', thumb: '/style-thumbs/urban-romance-comic.jpg' },
      { label: 'Manhwa lãng mạn', value: 'korean romance webtoon',
        prompt:   'Phong cách truyện cuộn Hàn thuần ái, nét tối giản sạch, pastel dịu và chuyển màu, nhân vật thanh tú trẻ trung, khung dọc chừa trắng, không khí rung động đầu đời, bóng mềm và điểm sáng, giống webtoon tình cảm Hàn',
        promptEn: 'Korean romance webtoon style, clean minimal linework, soft pastel gradients, delicate youthful characters, vertical scroll composition, innocent first love mood, soft cel shading and highlights, Korean BL or romance manhwa aesthetic',
        color: 'linear-gradient(135deg,#ffd6e8,#b4a7d6)', thumb: '/style-thumbs/korean-romance-webtoon.jpg' },
    ]
  },
  {
    label: 'Hội hoạ nghệ thuật',
    options: [
      { label: 'Màu nước',    value: 'watercolor',
        prompt:   'Phong cách tranh màu nước, chồng màu ướt viền mềm, màu trong loang, màu chảy lan tự nhiên, chất sợi giấy, nét cọ ấn tượng, tông sáng dịu, chất lượng minh hoạ vẽ tay tinh xảo',
        promptEn: 'watercolor painting, soft wet-on-wet edges, transparent color washes, flowing pigment blooms, delicate paper texture, impressionistic strokes, luminous pastel tones, fine art illustration',
        color: 'linear-gradient(135deg,#a8d8ea,#ffd3b6)', thumb: '/style-thumbs/watercolor.jpg' },
      { label: 'Sơn dầu',    value: 'oil painting',
        prompt:   'Phong cách sơn dầu trên vải, chất đắp dày, nét cọ có hướng mạnh mẽ, màu sâu bão hoà, ánh sáng tương phản kiểu bậc thầy cổ điển, tác phẩm cấp bảo tàng, kế thừa mỹ học Phục hưng',
        promptEn: 'oil painting on canvas, rich impasto textures, thick directional brushwork, deep saturated colors, old master chiaroscuro lighting, museum quality fine art, classical Renaissance aesthetic',
        color: 'linear-gradient(135deg,#d4a76a,#6b3728)', thumb: '/style-thumbs/oil-painting.jpg' },
      { label: 'Ký hoạ',    value: 'sketch',
        prompt:   'Ký hoạ bút chì tinh xảo, chất vẽ than chì, đường gạch và đan lưới chuẩn xác, xử lý sắc độ, chất lượng sổ phác thảo mỹ thuật, đơn sắc đen trắng, sức biểu cảm nguyên bản, kết cấu than trên giấy',
        promptEn: 'detailed pencil sketch, graphite drawing, precise hatching and crosshatching, tonal shading, fine art sketchbook quality, monochrome, raw artistic energy, charcoal texture',
        color: 'linear-gradient(135deg,#f0f0f0,#888)',    thumb: '/style-thumbs/sketch.jpg' },
      { label: 'Tranh khắc',    value: 'woodblock print',
        prompt:   'Phong cách tranh khắc gỗ truyền thống, mỹ học ukiyo-e, mảng màu phẳng lớn, hệ màu hài hoà giới hạn, kỹ thuật in Nhật Bản, đường nét đồ hoạ, bố cục kiểu Hokusai',
        promptEn: 'traditional woodblock print, ukiyo-e inspired, bold flat color areas, limited harmonious palette, Japanese printmaking aesthetic, graphic linework, Hokusai style composition',
        color: 'linear-gradient(135deg,#4a3728,#c9a87c)', thumb: '/style-thumbs/woodblock.jpg' },
      { label: 'Ấn tượng',  value: 'impressionist',
        prompt:   'Phong cách sơn dầu ấn tượng, nét cọ phóng khoáng biểu cảm, hiệu ứng nắng loang lổ, màu bổ túc rực rỡ, kiểu Monet Renoir, ánh sáng tự nhiên vẽ ngoài trời, không khí và ánh màu hoà quyện',
        promptEn: 'impressionist oil painting, loose expressive brushstrokes, dappled sunlight effect, vibrant complementary colors, Monet-Renoir style, plein air outdoor painting, atmospheric light and color',
        color: 'linear-gradient(135deg,#7ec8e3,#f9c74f)', thumb: '/style-thumbs/impressionist.jpg' },
    ]
  },
  {
    label: 'Giả tưởng / Khoa học viễn tưởng',
    options: [
      { label: 'Giả tưởng',    value: 'fantasy',
        prompt:   'Nghệ thuật số giả tưởng sử thi, không khí kỳ ảo, ánh sáng giờ vàng kịch tính, sinh vật thần thoại và thế giới phép thuật, toàn cảnh hùng vĩ, concept art chi tiết cao, chất lượng minh hoạ hội hoạ',
        promptEn: 'epic fantasy digital art, magical ethereal atmosphere, dramatic golden hour lighting, mythical creatures and enchanted world, sweeping landscape, highly detailed concept art, painterly illustration quality',
        color: 'linear-gradient(135deg,#6a0572,#e8b86d)', thumb: '/style-thumbs/fantasy.jpg' },
      { label: 'Giả tưởng hắc ám', value: 'dark fantasy',
        prompt:   'Phong cách nghệ thuật giả tưởng hắc ám, không khí gothic u uất, tông tối đè nén, ánh viền kịch tính, yếu tố huyền bí Cthulhu, chi tiết baroque cầu kỳ, thế giới quan khắc nghiệt thô ráp, giao thoa kinh dị và giả tưởng',
        promptEn: 'dark fantasy art, gothic ominous atmosphere, brooding dark palette, dramatic rim lighting, eldritch and arcane elements, baroque ornate detail, grim and gritty world, horror fantasy crossover',
        color: 'linear-gradient(135deg,#0d0d0d,#6b0f1a)', thumb: '/style-thumbs/dark-fantasy.jpg' },
      { label: 'Khoa học viễn tưởng',    value: 'sci-fi',
        prompt:   'Concept art khoa học viễn tưởng, yếu tố công nghệ tương lai, giao diện hologram, mỹ học thiết kế văn minh tiên tiến, chất liệu tối giản, vật liệu thời đại vũ trụ, giao diện tương tác phát sáng, phong cách hard sci-fi tả thực',
        promptEn: 'science fiction concept art, futuristic technology, holographic displays, sleek advanced civilization design, clean sci-fi aesthetic, space age materials, glowing interfaces, hard sci-fi realism',
        color: 'linear-gradient(135deg,#0a0a2e,#00d4ff)', thumb: '/style-thumbs/sci-fi.jpg' },
      { label: 'Cyberpunk', value: 'cyberpunk',
        prompt:   'Mỹ học cyberpunk, phố mưa đẫm ánh neon, siêu đô thị phản địa đàng, công nghệ cao đời sống thấp, bảng quảng cáo phát sáng san sát, không khí đêm mưa đen kịt, neon hồng tím và xanh điện, khí chất phim noir Blade Runner',
        promptEn: 'cyberpunk aesthetic, neon-soaked rain-slicked streets, dystopian megacity, high tech low life, glowing advertising billboards, dark wet night, neon pink magenta and electric blue, blade runner noir atmosphere',
        color: 'linear-gradient(135deg,#0d0221,#ff00ff)', thumb: '/style-thumbs/cyberpunk.jpg' },
      { label: 'Steampunk', value: 'steampunk',
        prompt:   'Mỹ học steampunk, giả tưởng công nghiệp thời Victoria, bánh răng và ống đồng sáng bóng, máy móc chạy hơi nước, tông nâu ấm, cơ cấu tinh xảo, kính bảo hộ và mũ phớt, chi tiết bộ máy đồng hồ lộng lẫy',
        promptEn: 'steampunk aesthetic, Victorian era industrial fantasy, polished brass gears and copper cogs, steam powered machinery, sepia warm tones, elaborate mechanical contraptions, goggles and top hats, ornate clockwork',
        color: 'linear-gradient(135deg,#3d2b1f,#c87941)', thumb: '/style-thumbs/steampunk.jpg' },
      { label: 'Hậu tận thế', value: 'post-apocalyptic',
        prompt:   'Hoang mạc phế thổ tận thế, di tích văn minh sụp đổ, tông xám ít bão hoà, không khí sinh tồn ngày tận thế, công trình mục nát và đổ nát, bụi và đá vụn mịt mù, ánh sáng kịch tính mạnh, mỹ học Mad Max',
        promptEn: 'post-apocalyptic wasteland, ruined crumbling civilization, harsh desaturated color palette, survival atmosphere, decayed architecture, dust and debris, harsh dramatic light, Mad Max aesthetic',
        color: 'linear-gradient(135deg,#3d3117,#8b7355)', thumb: '/style-thumbs/post-apoc.jpg' },
    ]
  },
  {
    label: 'Kỹ thuật số / Hiện đại',
    options: [
      { label: 'Render 3D', value: '3d render',
        prompt:   'Render CGI 3D, chiếu sáng toàn cục dò tia, chất tả thực tán xạ dưới bề mặt, đèn studio HDRI, mô hình đa giác độ chính xác cao, quy trình render vật lý, chất lượng cấp Octane hoặc Redshift, độ chính xác cấp trực quan hoá sản phẩm',
        promptEn: '3D CGI render, ray tracing global illumination, photorealistic subsurface scattering, studio HDRI lighting, high polygon model, physically based rendering, Octane or Redshift quality, product visualization',
        color: 'linear-gradient(135deg,#1a1a2e,#4facfe)', thumb: '/style-thumbs/3d-render.jpg' },
      { label: 'Pixel art',  value: 'pixel art',
        prompt:   'Phong cách pixel art, mỹ học game retro 16-bit, bảng màu giới hạn, hạt pixel cạnh sắc, chất nghệ thuật sprite, thị giác RPG Nhật cổ điển, hình game isometric hoặc cuộn ngang',
        promptEn: 'pixel art, 16-bit retro game aesthetic, limited color palette, crisp hard pixels, sprite art style, classic JRPG visual, isometric or side-scroll game art',
        color: 'linear-gradient(135deg,#6272a4,#50fa7b)', thumb: '/style-thumbs/pixel-art.jpg' },
      { label: 'Low poly', value: 'low poly',
        prompt:   'Nghệ thuật hình học low poly, mặt cắt tam giác phẳng, số đa giác tối giản, mảng màu sạch ghép lại, mỹ học hình học hiện đại, phong cách gấp giấy 3D, cảm giác nghệ thuật số trừu tượng',
        promptEn: 'low poly geometric art, flat triangular faceted surfaces, minimal polygon count, clean colorful facets, modern geometric aesthetic, 3D origami style, abstract digital art',
        color: 'linear-gradient(135deg,#2193b0,#6dd5ed)', thumb: '/style-thumbs/low-poly.jpg' },
      { label: 'Tối giản',    value: 'minimalist',
        prompt:   'Mỹ học thiết kế tối giản, bố cục sạch không rối, chừa trắng thoáng, hình khối đơn giản, hệ đơn sắc giới hạn, chủ nghĩa hiện đại Bauhaus, vẻ đẹp tiết chế thanh lịch',
        promptEn: 'minimalist design, clean uncluttered composition, generous negative space, simple geometric forms, limited monochromatic palette, modern Bauhaus aesthetic, sophisticated elegant simplicity',
        color: 'linear-gradient(135deg,#e0e0e0,#bdbdbd)', thumb: '/style-thumbs/minimalist.jpg' },
      { label: 'Mộng ảo duy mỹ', value: 'dreamy',
        prompt:   'Mỹ học mộng ảo, nền mờ màu kem, pastel dịu, không khí phát sáng thanh thoát, ánh sáng mềm lãng mạn, sương và quầng sáng tinh tế, chất phép màu cổ tích, cảm giác mơ soft focus',
        promptEn: 'dreamy aesthetic, creamy soft bokeh background, pastel color palette, ethereal glowing atmosphere, romantic soft lighting, delicate haze and glow, fairy tale magical quality, soft focus dreamy',
        color: 'linear-gradient(135deg,#ffecd2,#fcb69f)', thumb: '/style-thumbs/dreamy.jpg' },
    ]
  },
]

/**
 * Tìm đối tượng phong cách theo value
 * @param {string} val
 * @returns {object|null}
 */
export function findStyleOption(val) {
  for (const group of generationStyleOptions) {
    const found = group.options.find(o => o.value === val)
    if (found) return found
  }
  return null
}

/**
 * Lấy prompt tiếng Anh gửi cho AI ảnh/video (hiệu quả nhất)
 * @param {string} val - value của phong cách
 * @returns {string|undefined}
 */
export function getStylePromptEn(val) {
  const v = (val || '').toString().trim()
  if (!v) return undefined
  // Không có tham số thứ hai thì không lấy được mô tả của người dùng; đừng dùng định danh ngắn custom làm prompt
  if (v === CUSTOM_STYLE_VALUE) return undefined
  const opt = findStyleOption(v)
  if (opt) return opt.promptEn || opt.prompt || v
  return v
}

/**
 * Lấy mô tả phong cách bản địa (để hiển thị trên giao diện hoặc ghép prompt bối cảnh)
 * @param {string} val - value của phong cách
 * @returns {string|undefined}
 */
export function getStylePromptZh(val) {
  const v = (val || '').toString().trim()
  if (!v) return undefined
  if (v === CUSTOM_STYLE_VALUE) return undefined
  const opt = findStyleOption(v)
  if (opt) return opt.prompt || opt.promptEn || v
  return v
}

/**
 * Dùng khi lưu metadata phim: trường quy ước với backend style_prompt_zh / style_prompt_en.
 * Chưa chọn phong cách thì trả chuỗi rỗng, ghi vào sẽ đè trường phong cách trong metadata cũ.
 * Với phong cách tuỳ chỉnh (custom), tham số thứ hai là mô tả của người dùng, zh/en ghi cùng một văn bản.
 */
export function stylePromptMetadataForSave(styleValue, customPrompt) {
  const v = (styleValue || '').toString().trim()
  if (!v) return { style_prompt_zh: '', style_prompt_en: '' }
  if (v === CUSTOM_STYLE_VALUE) {
    const text = (customPrompt != null ? String(customPrompt) : '').trim()
    return { style_prompt_zh: text, style_prompt_en: text }
  }
  const opt = findStyleOption(v)
  if (!opt) return { style_prompt_zh: v, style_prompt_en: v }
  return {
    style_prompt_zh: opt.prompt || opt.promptEn || '',
    style_prompt_en: opt.promptEn || opt.prompt || '',
  }
}

/** Tên hiển thị cho danh sách/nút mở */
export function getStyleLabel(val) {
  const v = (val || '').toString().trim()
  if (!v) return ''
  if (v === CUSTOM_STYLE_VALUE) return 'Tuỳ chỉnh'
  const opt = findStyleOption(v)
  return opt?.label || v
}

/**
 * Dự án cũ chỉ có dramas.style (value) mà metadata không có mô tả phong cách dài thì tự saveOutline gộp ghi vào,
 * để mergeCfgStyleWithDrama ở backend lấy được default_style_en. Không ghi đè style_prompt_en đã có.
 * @returns {Promise<object>} Đối tượng phim đã cập nhật (thất bại hoặc không đổi thì trả nguyên drama)
 */
export async function backfillDramaStylePromptMetadataIfNeeded(dramaAPI, dramaId, drama) {
  if (!drama || dramaId == null) return drama
  const styleVal = (drama.style || '').toString().trim()
  if (!styleVal) return drama
  if (styleVal === CUSTOM_STYLE_VALUE) return drama
  const hasEn = (drama.metadata?.style_prompt_en || '').toString().trim()
  if (hasEn) return drama
  const patch = stylePromptMetadataForSave(styleVal)
  if (!(patch.style_prompt_en || '').toString().trim()) return drama
  try {
    await dramaAPI.saveOutline(dramaId, { metadata: patch })
    return await dramaAPI.get(dramaId)
  } catch (_) {
    return drama
  }
}
