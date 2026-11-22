import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from 'react-modal';
import IpdHeader from '../../header/IpdHeader';
import { IpdSessionContext } from '../../services/ipdSession';
import { apiMessage, clearSessionToken, ipdApi } from '../../services/ipdApi';
import ReportPdfPreview from './ReportPdfPreview';

const columns = [
  ['orderitemcode', 'รหัสยา', 100],
  ['orderitemname', 'ชื่อยา', 500],
  ['instructioncode', 'วิธีใช้', 150],
  ['frequencycode', 'ความถี่', 150],
  ['orderqty', 'จำนวนที่จ่าย', 150],
  ['ed', 'ED', 120],
  ['ned', 'NED', 120],
  ['etc', 'อื่นๆ', 120],
];
const button =
  'border border-gray-400 bg-white px-4 py-2 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400';
const rowHeight = 30;
const blankTotals = { ed: 0, ned: 0, total: 0 };
// Match the default 15-significant-digit VB Double display without changing
// the saved amounts or the report calculations.
const numberText = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  maximumSignificantDigits: 15,
}).format;
export default function IpdDrugUseReport() {
  const { user, context } = useContext(IpdSessionContext);
  const navigate = useNavigate();
  const [an, setAn] = useState(''),
    [year, setYear] = useState('current');
  const [options, setOptions] = useState(null),
    [optionsError, setOptionsError] = useState('');
  const [retry, setRetry] = useState(0),
    [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false),
    [printing, setPrinting] = useState(false);
  const [message, setMessage] = useState(''),
    [notice, setNotice] = useState('');
  const [sort, setSort] = useState(null),
    [selected, setSelected] = useState(null);
  const [scrollTop, setScrollTop] = useState(0),
    [height, setHeight] = useState(500);
  const [pdf, setPdf] = useState(null),
    [pdfOpen, setPdfOpen] = useState(false);
  const [page, setPage] = useState(1),
    [zoom, setZoom] = useState('Fit');
  const grid = useRef(null),
    input = useRef(null),
    readRequest = useRef(null),
    pdfRequest = useRef(null),
    pdfUrl = useRef(null);
  useEffect(() => {
    const request = new AbortController();
    setOptions(null);
    setOptionsError('');
    ipdApi
      .get('/reports/ipd-drug-use/options', { signal: request.signal })
      .then(({ data }) => {
        if (!request.signal.aborted) setOptions(data);
      })
      .catch((error) => {
        if (!request.signal.aborted)
          setOptionsError(apiMessage(error, 'โหลดตัวเลือกปีไม่ได้'));
      });
    return () => request.abort();
  }, [retry]);
  useEffect(() => {
    const observer = new ResizeObserver((entries) =>
      setHeight(entries[0].contentRect.height)
    );
    observer.observe(grid.current);
    return () => observer.disconnect();
  }, []);
  useEffect(
    () => () => {
      readRequest.current?.abort();
      pdfRequest.current?.abort();
      if (pdfUrl.current) URL.revokeObjectURL(pdfUrl.current);
    },
    []
  );
  const reset = () => {
    readRequest.current?.abort();
    pdfRequest.current?.abort();
    if (pdfUrl.current) URL.revokeObjectURL(pdfUrl.current);
    pdfUrl.current = null;
    setResult(null);
    setPdf(null);
    setPdfOpen(false);
    setLoading(false);
    setPrinting(false);
    setMessage('');
    setSort(null);
    setSelected(null);
    setScrollTop(0);
    if (grid.current) grid.current.scrollTop = 0;
  };
  const search = async (event) => {
    event.preventDefault();
    reset();
    const value = an.trim();
    if (!value) {
      setMessage('คุณยังไม่ได้กรอก AN');
      input.current.focus();
      return;
    }
    const request = new AbortController();
    readRequest.current = request;
    setLoading(true);
    try {
      const { data } = await ipdApi.get('/reports/ipd-drug-use/rows', {
        params: { an: value, year },
        signal: request.signal,
        timeout: 300000,
      });
      if (request.signal.aborted) return;
      setResult(data);
      setAn('');
      input.current.focus();
      if (!data.rows.length) setMessage('ไม่พบข้อมูล');
    } catch (error) {
      if (!request.signal.aborted)
        setMessage(
          error.code === 'ECONNABORTED'
            ? 'การรวมประวัติการใช้ยาใช้เวลาเกินกำหนด กรุณาลองใหม่'
            : apiMessage(error, 'โหลดข้อมูลไม่ได้ กรุณาลองใหม่')
        );
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  };
  const print = async () => {
    if (!result?.rows.length || printing) return;
    if (pdf) {
      setPdfOpen(true);
      return;
    }
    const request = new AbortController();
    pdfRequest.current?.abort();
    pdfRequest.current = request;
    setPrinting(true);
    setMessage('');
    try {
      const response = await ipdApi.post(
        '/reports/ipd-drug-use/pdf',
        {
          ...result.filters,
          snapshot: result.snapshot,
        },
        { responseType: 'blob', signal: request.signal, timeout: 300000 }
      );
      if (request.signal.aborted) return;
      const url = URL.createObjectURL(response.data);
      pdfUrl.current = url;
      setPdf({
        file: response.data,
        url,
        pages: Number(response.headers['x-report-pages']) || 1,
      });
      setPage(1);
      setZoom('Fit');
      setPdfOpen(true);
    } catch (error) {
      if (request.signal.aborted) return;
      let text =
        error.code === 'ECONNABORTED'
          ? 'การจัดทำ PDF ใช้เวลาเกินกำหนด กรุณาลองใหม่'
          : 'สร้าง PDF ไม่ได้ กรุณาลองใหม่';
      if (error.response?.data instanceof Blob) {
        try {
          text = JSON.parse(await error.response.data.text()).message || text;
        } catch {
          /* Keep fallback. */
        }
      } else text = apiMessage(error, text);
      setMessage(text);
    } finally {
      if (!request.signal.aborted) setPrinting(false);
    }
  };
  const rows = useMemo(() => {
    const values = (result?.rows || []).map((row, index) => ({
      ...row,
      index,
    }));
    if (!sort) return values;
    return values.sort(
      (a, b) =>
        (typeof a[sort.key] === 'number'
          ? a[sort.key] - b[sort.key]
          : a[sort.key].localeCompare(b[sort.key], 'th')) * sort.direction
    );
  }, [result, sort]);
  const start = Math.max(
    0,
    Math.floor(Math.max(0, scrollTop - 36) / rowHeight) - 8
  );
  const end = Math.min(rows.length, start + Math.ceil(height / rowHeight) + 18);
  const patient = result?.patient,
    totals = result?.totals || blankTotals;
  const download = () => {
    const anchor = document.createElement('a');
    anchor.href = pdf.url;
    anchor.download = 'IPD-Drug-Use-Report.pdf';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  };
  return (
    <div className="flex h-screen min-h-[540px] flex-col bg-custom-or font-sans text-xs text-gray-900">
      <IpdHeader
        onNavigate={(path, label) => {
          const targets = {
            '/': '/ipd',
            '/ipd': '/ipd',
            '/screening': '/ipd/screening?mode=continue-wait',
            '/quickorder': '/ipd/quick-order',
            '/checkout': '/ipd/checkout',
            '/medtranfer': '/ipd/med-transfer',
          };
          if (targets[path]) navigate(targets[path]);
          else setNotice(`เมนู ${label} ยังไม่เปิดใช้งานในรุ่นดูข้อมูล`);
        }}
      />
      <main
        aria-label="การใช้ยาของผู้ป่วยใน"
        className="flex min-h-0 flex-1 flex-col gap-1 p-1"
      >
        <div className="flex justify-between px-2 py-1">
          <h1>Report &gt; การใช้ยาของผู้ป่วย &gt; การใช้ยาของผู้ป่วยใน</h1>
          <span>ดูข้อมูลเท่านั้น</span>
        </div>
        {notice && (
          <p role="status" className="bg-blue-50 p-2">
            {notice}
          </p>
        )}
        {optionsError && (
          <p role="alert" className="bg-red-50 p-2 text-red-800">
            {optionsError}{' '}
            <button
              className={button}
              onClick={() => setRetry((value) => value + 1)}
            >
              โหลดปีใหม่
            </button>
          </p>
        )}
        {message && (
          <p role="status" className="bg-amber-50 p-2 text-amber-900">
            {message}
          </p>
        )}
        <div className="shrink-0 overflow-x-auto">
          <div className="flex min-w-[1050px] items-center gap-2 border border-gray-400 bg-slate-100 p-2">
            <form
              aria-label="ค้นหาการใช้ยาของผู้ป่วยใน"
              onSubmit={search}
              className="flex items-center gap-2"
            >
              <label htmlFor="drug-use-an" className="text-lg">
                AN :
              </label>
              <input
                ref={input}
                id="drug-use-an"
                autoFocus
                value={an}
                onChange={(event) => setAn(event.target.value)}
                maxLength={32}
                className="w-40 border border-gray-400 bg-white px-2 py-2 text-lg"
              />
              <button
                className={`${button} h-14`}
                disabled={!options || Boolean(optionsError)}
              >
                {loading ? 'กำลังค้นหา…' : 'Search'}
              </button>
              <button
                type="button"
                className={`${button} h-14`}
                onClick={print}
                disabled={!result?.rows.length || loading || printing}
              >
                {printing ? 'กำลังสร้าง PDF…' : 'Print'}
              </button>
            </form>
            <fieldset className="min-w-0 flex-1 border border-gray-400 px-2 pb-2">
              <legend className="px-1">ข้อมูลผู้ป่วย</legend>
              <div className="mb-1 flex items-center gap-4">
                <label>
                  ปี:{' '}
                  <select
                    aria-label="ปีข้อมูลการใช้ยา"
                    title="ปีแรกใช้ฐานข้อมูลปัจจุบันตามโปรแกรมเดิม"
                    value={year}
                    onChange={(event) => {
                      reset();
                      setYear(event.target.value);
                    }}
                    disabled={!options}
                    className="border border-gray-400 bg-white px-2 py-1"
                  >
                    {options ? (
                      options.years.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))
                    ) : (
                      <option value="current">กำลังโหลด…</option>
                    )}
                  </select>
                </label>
                <span>
                  HN: <strong>{patient?.hn || '-'}</strong>
                </span>
                <span>
                  AN: <strong>{patient?.an || '-'}</strong>
                </span>
                <span>
                  หอผู้ป่วย: <strong>{patient?.wardname || '-'}</strong>
                </span>
              </div>
              <div className="flex flex-wrap gap-x-5">
                <span>
                  ชื่อผู้ป่วย: <strong>{patient?.patientnameTH || '-'}</strong>
                </span>
                <span>
                  อายุ: <strong>{patient?.patientdob || '-'}</strong>
                </span>
                <span>
                  สิทธิ์: <strong>{patient?.rightnameTH || '-'}</strong>
                </span>
              </div>
            </fieldset>
          </div>
        </div>
        <div
          ref={grid}
          role="region"
          aria-label="ตารางรายการการใช้ยา"
          tabIndex={0}
          aria-busy={loading}
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
          className="min-h-0 flex-1 overflow-auto border border-gray-400 bg-white"
        >
          <table
            aria-label="รายการการใช้ยาของผู้ป่วยใน"
            className="w-full table-fixed text-left"
            style={{ minWidth: 1410 }}
          >
            <colgroup>
              {columns.map(([key, , width]) => (
                <col key={key} style={{ width }} />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-10 bg-custom-r1">
              <tr>
                {columns.map(([key, title]) => (
                  <th
                    key={key}
                    aria-sort={
                      sort?.key === key
                        ? sort.direction === 1
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                    className="h-9 border border-gray-300 text-center"
                  >
                    <button
                      type="button"
                      className="w-full px-2 py-2"
                      onClick={() => {
                        setSort({
                          key,
                          direction: sort?.key === key ? -sort.direction : 1,
                        });
                        setScrollTop(0);
                        grid.current.scrollTop = 0;
                      }}
                    >
                      {title}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {start > 0 && (
                <tr aria-hidden="true">
                  <td colSpan={8} style={{ height: start * rowHeight }} />
                </tr>
              )}
              {rows.slice(start, end).map((row) => (
                <tr
                  key={row.index}
                  onClick={() => setSelected(row.index)}
                  className={
                    selected === row.index ? 'bg-blue-100' : 'hover:bg-blue-50'
                  }
                  style={{ height: rowHeight }}
                >
                  {columns.map(([key], index) => (
                    <td
                      key={key}
                      title={String(row[key])}
                      className={`overflow-hidden whitespace-nowrap border border-gray-300 px-2 ${index > 1 ? 'text-center' : ''}`}
                    >
                      <span className="block truncate">
                        {typeof row[key] === 'number'
                          ? numberText(row[key])
                          : row[key]}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
              {end < rows.length && (
                <tr aria-hidden="true">
                  <td
                    colSpan={8}
                    style={{ height: (rows.length - end) * rowHeight }}
                  />
                </tr>
              )}
              {!rows.length && (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-gray-500">
                    {loading
                      ? 'กำลังค้นหาข้อมูล…'
                      : result
                        ? 'ไม่พบข้อมูล'
                        : 'กรอก AN แล้วกด Search'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div
          aria-label="ยอดรวมการใช้ยา"
          className="flex shrink-0 flex-wrap gap-x-6 bg-black px-4 py-2 text-xl font-bold"
        >
          <span className="text-yellow-500">
            ED : {numberText(totals.ed)} บาท |
          </span>
          <span className="text-green-500">
            NED : {numberText(totals.ned)} บาท |
          </span>
          <span className="text-red-500">
            รวม : {numberText(totals.total)} บาท
          </span>
        </div>
      </main>
      <footer className="flex shrink-0 justify-between bg-blue-100 px-3 py-2">
        <span>
          [{context.roomCode}] {context.roomName} · ดูข้อมูลเท่านั้น
        </span>
        <span>
          {user.name || user.id} · {user.positionName}{' '}
          <button
            className="ml-3 rounded bg-red-500 px-3 py-1 text-white"
            onClick={() => {
              clearSessionToken();
              navigate('/login', { replace: true });
            }}
          >
            ออกจากระบบ
          </button>
        </span>
      </footer>
      <Modal
        isOpen={pdfOpen}
        onRequestClose={() => setPdfOpen(false)}
        appElement={document.getElementById('root')}
        contentLabel="ตัวอย่าง PDF การใช้ยาของผู้ป่วยใน"
        overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2"
        className="flex h-[95vh] w-[95vw] flex-col gap-1 border border-gray-500 bg-white p-2 outline-none"
      >
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <strong>IPD Drug Use Report</strong>
          <button
            className={button}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            disabled={page <= 1}
          >
            ก่อนหน้า
          </button>
          <span>
            หน้า {page} / {pdf?.pages || 1}
          </span>
          <button
            className={button}
            onClick={() => setPage((value) => Math.min(pdf.pages, value + 1))}
            disabled={!pdf || page >= pdf.pages}
          >
            ถัดไป
          </button>
          <select
            aria-label="ขนาด PDF"
            value={zoom}
            onChange={(event) => setZoom(event.target.value)}
            className={button}
          >
            <option value="Fit">พอดีหน้า</option>
            <option value="FitH">พอดีความกว้าง</option>
            <option value="100">100%</option>
            <option value="150">150%</option>
          </select>
          <button className={button} onClick={download}>
            ดาวน์โหลด PDF
          </button>
          <button
            className={`${button} ml-auto`}
            onClick={() => setPdfOpen(false)}
          >
            ปิด
          </button>
        </div>
        {pdf && (
          <ReportPdfPreview
            file={pdf.file}
            page={page}
            zoom={zoom}
            title="การใช้ยาของผู้ป่วยใน"
          />
        )}
      </Modal>
    </div>
  );
}
