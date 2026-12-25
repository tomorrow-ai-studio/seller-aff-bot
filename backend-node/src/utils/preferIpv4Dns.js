/**
 * Lỗ đen IPv6 hay gặp trên Windows: DNS trả IPv6 của Cloudflare (vd. 2606:4700::…) rồi
 * kết nối ETIMEDOUT, trong khi IPv4 cùng host vẫn dùng được. Bản Electron đóng gói đặc biệt dễ dính khi gọi ra ngoài.
 *
 * Gọi ở giai đoạn sớm nhất của tiến trình để getaddrinfo / fetch / http(s) ưu tiên IPv4.
 */
const dns = require('dns');
const net = require('net');

function preferIpv4Dns() {
  try {
    if (typeof dns.setDefaultResultOrder === 'function') {
      dns.setDefaultResultOrder('ipv4first');
    }
  } catch (_) {}
  try {
    // Node 18.13+ / Node tích hợp trong Electron: rút ngắn thời gian chờ Happy Eyeballs, lùi về IPv4 nhanh hơn
    if (typeof net.setDefaultAutoSelectFamily === 'function') {
      net.setDefaultAutoSelectFamily(true);
    }
    if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === 'function') {
      net.setDefaultAutoSelectFamilyAttemptTimeout(300);
    }
  } catch (_) {}
}

preferIpv4Dns();

module.exports = { preferIpv4Dns };
