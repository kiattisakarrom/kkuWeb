# ตรวจเซิร์ฟเวอร์กรณี iPhone หาโดเมนไม่พบ — 2 พฤศจิกายน 2026

## ข้อสรุปจากการตรวจจริง

พบความผิดปกติที่ DNS ภายในซึ่งโดเมนพึ่งพาอยู่ ไม่พบการตั้งค่าใน Ubuntu Nginx ที่แยกบล็อก iOS คำตอบ `SERVFAIL` ของ DNS เป็นข้อผิดพลาดที่ตรวจซ้ำได้ แต่ยังต้องตรวจ DNS configuration และทดสอบกับ iPhone หลังแก้เพื่อยืนยันว่าเป็นสาเหตุของอุปกรณ์นั้น

รูปจากผู้ใช้แสดง Safari หา server ไม่พบ และ Chrome แสดง `ERR_NAME_NOT_RESOLVED` เป็นความล้มเหลวในการหาชื่อก่อนโหลดเว็บ ไม่ใช่หลักฐานว่า React หรือ certificate เสีย

## เส้นทางปัจจุบัน

```text
phramcare.kkh.go.th CNAME starbase.kkh.go.th
starbase.kkh.go.th A 10.0.4.44
10.0.4.44:443 → Ubuntu 192.168.222.206:80 → 127.0.0.1:8080 → Docker frontend/backend
```

DNS ภายในที่ตรวจ: `10.0.4.115`, `10.0.4.124`, `10.0.4.125`

## ผล DNS

| ชื่อที่ถาม | ประเภท | ผลจาก DNS ภายใน |
|---|---|---|
| phramcare.kkh.go.th | A | NOERROR, CNAME และ IPv4 10.0.4.44 |
| phramcare.kkh.go.th | AAAA | NOERROR แต่มีเพียง CNAME ไม่มีผลลัพธ์ปลายทาง |
| phramcare.kkh.go.th | HTTPS | ส่วนใหญ่ NOERROR พร้อม CNAME อย่างเดียว; รอบแรกที่ .115 พบ SERVFAIL |
| starbase.kkh.go.th | A | NOERROR, IPv4 10.0.4.44 |
| starbase.kkh.go.th | AAAA | SERVFAIL ทั้งสาม DNS |
| starbase.kkh.go.th | HTTPS (TYPE65) | SERVFAIL ทั้งสาม DNS |
| starbase.kkh.go.th | SVCB (TYPE64) | SERVFAIL ทั้งสาม DNS |

ตรวจซ้ำ AAAA และ HTTPS ของ starbase โดยเปลี่ยนเป็น TCP, ปิด EDNS และส่ง checking-disabled flag แล้ว ยังคง SERVFAIL ทั้งสาม DNS จึงไม่ได้หายไปเมื่อเปลี่ยนเฉพาะ transport หรือ flags เหล่านี้

โดเมนควบคุม `www.apple.com` ตอบ NOERROR สำหรับ A, AAAA และ HTTPS ผ่าน .124 แสดงว่า resolver ไม่ได้ล้มเหลวทุกโดเมน

Google DNS-over-HTTPS สาธารณะตอบ NOERROR โดยไม่มี Answer และมี SOA ของ `kkh.go.th` ทั้ง phramcare และ starbase สำหรับ A/AAAA/HTTPS หมายความว่าชื่อดังกล่าวไม่มี address record ที่ DNS สาธารณะตอบให้ ณ เวลาตรวจ ไม่ควรสับสนกับ SERVFAIL ของ DNS ภายใน

## ผลตรวจ Ubuntu

- Release `20261029-936b155`, frontend/backend ทั้งสอง healthy
- `nginx -T` ผ่าน และไม่มี allow/deny หรือเงื่อนไข user-agent ที่บล็อก iOS ใน effective config
- Nginx รับพอร์ต 80 ทั้ง IPv4/IPv6 แล้วส่งเข้า loopback 8080
- HTTPS สิ้นสุดที่ตัวกลาง 10.0.4.44; Ubuntu ไม่มี listener 443 ในโครงสร้างปัจจุบัน
- UFW อนุญาต incoming 80/443/22 สำหรับ IPv4 และ IPv6
- หน้า `https://phramcare.kkh.go.th/login` ตอบ HTTP 200
- error log ของ host Nginx ที่ตรวจไม่มีรายการ error
- Ubuntu มีเพียง systemd-resolved ที่ฟัง DNS บน loopback ไม่ได้ให้บริการ authoritative DNS แก่อุปกรณ์ลูกข่าย

## งานที่ต้องตรวจ/แก้บน DNS ภายใน

1. ตรวจ private zone, local record overrides, conditional forwarder และ upstream ของชื่อ starbase.kkh.go.th และ alias phramcare.kkh.go.th
2. ทำให้การถาม record ที่ไม่มีอยู่ตอบ negative answer ที่ถูกต้อง (`NOERROR/NODATA` พร้อมข้อมูล authority ตามบริบท) แทน SERVFAIL สำหรับชื่อที่มี A record อยู่
3. ตรวจให้ CNAME chain ของ phramcare จบอย่างถูกต้องเมื่อถาม AAAA และ HTTPS ด้วย ไม่ใช่สำเร็จเฉพาะ A
4. ตรวจ DNS logs ขณะ iPhone ทดสอบ เพื่อดู qname, qtype และ rcode จริง เปรียบเทียบกับ Android บนเครือข่ายเดียวกัน
5. หลังแก้ ให้ clear cache เฉพาะ record/zone ที่เกี่ยวข้องตามระบบ DNS ที่ใช้ และทดสอบซ้ำทั้งสาม resolver ก่อนทดสอบ iPhone

การไม่มี IPv6 address หรือ HTTPS RR ไม่ได้บังคับว่าต้องสร้าง record เหล่านั้น แต่ DNS ควรตอบว่าไม่มีข้อมูลอย่างถูกต้อง ห้ามใส่ IPv6 ที่ใช้งานไม่ได้เพื่อกลบข้อผิดพลาด ไม่ควรเปลี่ยน record ที่ใช้ร่วมกับเว็บอื่นจนกว่าจะเห็น config และขอบเขต zone จริง

ยังไม่ได้ระบุ software ของ DNS servers หรือแก้ configuration ของเครื่อง 10.0.4.115/.124/.125 เพราะการเข้าถึงที่มีในงานนี้เป็น SSH ของ Ubuntu เว็บเซิร์ฟเวอร์ ไม่ใช่บัญชีจัดการ DNS เหล่านั้น

## คำสั่งยืนยันสำหรับผู้ดูแล

```bash
dig @10.0.4.115 phramcare.kkh.go.th A
dig @10.0.4.115 starbase.kkh.go.th AAAA
dig @10.0.4.115 starbase.kkh.go.th HTTPS
dig +tcp @10.0.4.115 starbase.kkh.go.th HTTPS
# ตรวจซ้ำโดยเปลี่ยน DNS เป็น 10.0.4.124 และ 10.0.4.125
```

## ข้อมูลอ้างอิง

- [RFC 2308 — Negative Caching of DNS Queries](https://www.rfc-editor.org/rfc/rfc2308.html): แยกคำตอบ NODATA ออกจาก server failure
- [RFC 9460 §3.1 — Handling Resolution Failures](https://www.rfc-editor.org/rfc/rfc9460.html#section-3.1): บางบริบท client อาจยุติการเชื่อมต่อเมื่อ SVCB/HTTPS resolution ล้มเหลว จึงไม่ควรถือว่า SERVFAIL เทียบเท่าการไม่มี record และไม่ควรสรุปว่าแต่ละ browser จะ fallback เหมือนกัน

ไม่มีการเปลี่ยนโค้ดเว็บ, Nginx, Firewall, DNS configuration หรือฐานข้อมูลระหว่างการตรวจรอบนี้
