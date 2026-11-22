# ตรวจและแก้การเข้าเว็บจาก iOS — 31 ตุลาคม 2026

## สิ่งที่ยืนยันจากโค้ด

1. `front/config.jsx` เดิมใช้ `http://localhost:3000` เป็น API เมื่อรัน Vite แบบ development โทรศัพท์จึงเรียก localhost ของตัวเอง แม้จะเปิดหน้าเว็บจาก IP ของคอมพิวเตอร์ แก้ให้ใช้ origin ของหน้าเว็บโดยปริยายทั้ง dev/production และเพิ่ม `/dose` ใน Vite proxy คู่กับ `/api` ยังคงรองรับ `VITE_API_URL` ที่กำหนดเอง
2. Screening, เส้นทางกลับจากรายละเอียดผู้ป่วย, ME/DRP, IV Admixture และใบเบิกใช้ `Object.hasOwn` ซึ่งเพิ่มใน Safari 15.4 ยืนยันก่อนแก้ด้วยการจำลองไม่มีเมธอดนี้แล้ว `screeningReturnPath` โยน TypeError แม้เปิดจาก IPD ปกติ แก้ทุกจุดใน frontend เป็น `Object.prototype.hasOwnProperty.call` คงการปฏิเสธชื่อ property ที่สืบทอดจาก prototype

อ้างอิง: [Apple Safari 15.4 release notes](https://developer.apple.com/documentation/safari-release-notes/safari-15_4-release-notes), [WebKit Safari 15.4](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/), [Vite 5 build target](https://v5.vite.dev/config/build-options)

## ผลตรวจ

- Targeted ESLint และ production build ผ่าน
- Regression Screening 25/25 ผ่าน รวมการนำทางโดยไม่มี Object.hasOwn และการปฏิเสธ `fromScreening=toString`
- Vite dev server กับ API จำลองบน localhost: `/api/login-options` ตอบผ่าน proxy, Login user/password อย่างเดียวเข้า IPD ได้ เลือกหอ/เปิดรายละเอียดผู้ป่วย/เปิด Screening และแสดงใบสั่งยาได้ ไม่พบ console error ใน flow ที่ตรวจ
- ขยาย preview-interaction-fixes.cjs ให้รับ `QA_PORT` สำหรับทดสอบกับ proxy จริง ใช้ข้อมูลจำลอง ไม่มี database imports ไม่เรียก MySQL และไม่แก้ข้อมูลจริง

## ข้อจำกัดและสิ่งที่ยังต้องระบุ

- ยังไม่มี URL ที่ผู้ใช้เปิดจริง รุ่น iOS และอาการว่าเข้าเว็บไม่ได้เลย หน้าเว็บขาว หรือ Login ไม่ได้ จึงยังสรุปไม่ได้ว่าสองจุดนี้คือสาเหตุบนอุปกรณ์นั้น
- ตรวจ `https://phramcare.kkh.go.th/login` ซึ่งเป็นโดเมนในไฟล์ deploy จากเครื่องนี้: curl resolve host ไม่สำเร็จ และ Resolve-DnsName รายงาน DNS server failure ไม่ได้ยืนยันว่า DNS เสียทุกเครือข่าย หรือเป็นปัญหาเฉพาะ iOS และยังตรวจ certificate chain ไม่ได้
- ทดสอบ UI บนเบราว์เซอร์ในเครื่องและจำลองการไม่มี API JavaScript ไม่ใช่การทดสอบ Safari บน iPhone/iPad จริง ไม่รับรองฟังก์ชันทั้งหมดของ iOS รุ่นเก่า เช่น dialog หรือ PDF preview
- แก้เฉพาะโค้ดใน workspace ยังไม่ได้ commit, push, rebuild/restart หรือ deploy เซิร์ฟเวอร์จริง ต้องอัปเดตเซิร์ฟเวอร์ก่อนเว็บที่เผยแพร่จะใช้การแก้เหล่านี้
- หากเปิด Vite จากโทรศัพท์ ให้ใช้ IP/ชื่อเครื่องที่เข้าถึงได้และพอร์ต 3001 ในเครือข่ายที่เข้าถึงเครื่องเว็บได้ สำหรับ production ใช้ HTTPS/เส้นทาง Nginx เดิมตาม deploy/README.md
