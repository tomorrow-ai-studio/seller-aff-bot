/** Dữ liệu mẫu theo cấu trúc ReefAPI trả về cho sản phẩm 1736191204289906030 (rút gọn) */
const image = (id) => `https://p16-oec-sg.ibyteimg.com/tos/${id}~tplv.jpeg?x=1`;

const apiProduct = (id = '1736191204289906030', over = {}) => ({
  product: {
    product_id: id,
    title: 'Bộ 4 gói khăn giấy treo tường, tổng cộng 368 tờ',
    images: [image('a'), image('b'), image('a')],
    specifications: [{ name: 'Thương hiệu', value: 'mise' }],
    price: 39990, list_price: 119000, currency: 'VND',
    variant_options: [{ name: 'Màu', values: ['Gấu'] }],
    skus: [{ image: image('c') }],
    description: 'Mỗi bộ có 356 tờ.',
    description_images: [image('d'), image('b')],
    seller: { shop_name: 'Thế Giới Hàng Bách Hoá' },
    ...over,
  },
});
module.exports = { apiProduct };
