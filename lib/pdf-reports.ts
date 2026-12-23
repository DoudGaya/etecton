import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import QRCode from "qrcode";
import { brand } from "./brand";
import {
  modules,
  type Data,
  type ERPRecord,
  type User,
  type Workspace,
  money,
} from "./config";
import { visible } from "./engine";
import { db, record } from "./db";
const clean = (value: unknown) =>
  String(value ?? "—")
    .replaceAll("₦", "NGN ")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
export async function makePdfReport(
  user: User,
  workspace: Workspace,
  moduleName: string,
  rows: ERPRecord[],
  flat: Data[],
  from: string,
  to: string,
  origin: string,
  employee?: string,
  layout = "card",
) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(
    await readFile(
      path.join(process.cwd(), "app", "fonts", "Geist-Regular.ttf"),
    ),
    { subset: true },
  );
  const logo = await doc.embedPng(
    await readFile(path.join(process.cwd(), "public", brand.logo)),
  );
  const icon = await doc.embedPng(
    await readFile(path.join(process.cwd(), "public", brand.app192)),
  );
  const fit = (value: unknown, width: number, size: number) => {
    let label = clean(value);
    if (font.widthOfTextAtSize(label, size) <= width) return label;
    while (label.length && font.widthOfTextAtSize(label + "…", size) > width)
      label = label.slice(0, -1);
    return label + "…";
  };
  doc.setTitle(`${workspace.company} · ${moduleName} report`);
  doc.setAuthor(workspace.company);
  doc.setCreationDate(new Date());
  const text = (
    page: PDFPage,
    value: unknown,
    x: number,
    y: number,
    size = 9,
  ) =>
    page.drawText(clean(value), {
      x,
      y,
      size,
      font,
      color: rgb(0.16, 0.18, 0.2),
    });
  if (moduleName === "staff") {
    for (const row of rows.filter(
      (r) => r.status === "Approved" && !r.data.revisionOf,
    )) {
      const full = (await record(row.id))!;
      if (layout === "tag") {
        const page = doc.addPage([153, 198]);
        const qr = await doc.embedPng(
          await QRCode.toBuffer(`${origin}/verify/${full.data.qrToken}`, {
            width: 300,
            margin: 1,
          }),
        );
        page.drawImage(qr, { x: 26, y: 53, width: 101, height: 101 });
        page.drawImage(icon, { x: 8, y: 171, width: 22, height: 22 });
        text(page, fit(workspace.company, 110, 8), 34, 180, 8);
        text(page, String(row.data.name).slice(0, 25), 10, 35, 9);
        text(page, row.data.staffNumber, 10, 20, 9);
        continue;
      }
      const page = doc.addPage([243, 153]);
      page.drawRectangle({
        x: 0,
        y: 0,
        width: 243,
        height: 153,
        color: rgb(0.97, 0.98, 0.965),
      });
      page.drawRectangle({
        x: 0,
        y: 129,
        width: 243,
        height: 24,
        color: rgb(0.16, 0.19, 0.16),
      });
      page.drawImage(icon, { x: 9, y: 131, width: 20, height: 20 });
      page.drawText(fit(workspace.company, 195, 9), {
        x: 36,
        y: 137,
        size: 9,
        font,
        color: rgb(1, 1, 1),
      });
      text(page, String(row.data.name).slice(0, 22), 12, 109, 11);
      text(page, row.data.trade, 12, 93, 8);
      text(page, row.data.staffNumber, 12, 73, 10);
      text(page, workspace.reference, 12, 56, 7);
      text(
        page,
        `Status: ${row.data.qrActive === false ? "ID disabled" : row.data.state}`,
        12,
        41,
        7,
      );
      text(page, "STAFF IDENTIFICATION", 12, 17, 6);
      if (full.data.photoId) {
        const photo = await db()
          .prepare("SELECT mime,content FROM attachments WHERE id=?")
          .get(String(full.data.photoId));
        if (photo && ["image/png", "image/jpeg"].includes(String(photo.mime))) {
          try {
            const image =
              photo.mime === "image/png"
                ? await doc.embedPng(
                    new Uint8Array(photo.content as ArrayBuffer),
                  )
                : await doc.embedJpg(
                    new Uint8Array(photo.content as ArrayBuffer),
                  );
            page.drawImage(image, { x: 174, y: 80, width: 52, height: 52 });
          } catch {}
        }
      }
      const qr = await doc.embedPng(
        await QRCode.toBuffer(`${origin}/verify/${full.data.qrToken}`, {
          width: 200,
          margin: 1,
        }),
      );
      page.drawImage(qr, { x: 173, y: 12, width: 56, height: 56 });
    }
    if (!doc.getPageCount()) {
      const page = doc.addPage();
      page.drawImage(logo, { x: 40, y: 775, width: 150, height: 50 });
      text(page, "No approved staff profiles match this report.", 40, 750);
    }
    return doc.save();
  }
  let page!: PDFPage,
    y = 0,
    pageNo = 0;
  const newPage = () => {
    page = doc.addPage([842, 595]);
    pageNo++;
    page.drawImage(logo, { x: 35, y: 539, width: 138, height: 46 });
    page.drawText(fit(workspace.company, 617, 17), {
      x: 190,
      y: 558,
      size: 17,
      font,
      color: rgb(0.16, 0.19, 0.16),
    });
    text(
      page,
      fit(`${workspace.project} · ${workspace.reference}`, 617, 9),
      190,
      540,
      9,
    );
    text(
      page,
      `${moduleName === "progress" ? "Progress reconciliation" : modules[moduleName as keyof typeof modules]?.title || moduleName}${employee ? " · Individual payslip" : ""}`,
      35,
      519,
      12,
    );
    text(
      page,
      `Period: ${from} to ${to} · Currency: NGN · Timezone: Africa/Lagos`,
      35,
      503,
      8,
    );
    page.drawLine({
      start: { x: 35, y: 493 },
      end: { x: 807, y: 493 },
      thickness: 0.5,
      color: rgb(0.8, 0.82, 0.8),
    });
    text(
      page,
      `Generated ${new Date().toISOString()} · Page ${pageNo}`,
      35,
      18,
      7,
    );
    y = 476;
  };
  const wrap = (value: unknown, width: number, size: number) => {
    const words = clean(value).split(/\s+/),
      lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      if (font.widthOfTextAtSize(word, size) > width) {
        let current = "";
        for (const char of word) {
          if (font.widthOfTextAtSize(current + char, size) > width) {
            lines.push(current);
            current = char;
          } else current += char;
        }
        line = current;
      } else line = word;
    }
    if (line) lines.push(line);
    return lines.length ? lines : ["—"];
  };
  const table = (headers: string[], values: unknown[][], widths: number[]) => {
    const header = () => {
      page.drawRectangle({
        x: 35,
        y: y - 23,
        width: 772,
        height: 25,
        color: rgb(0.94, 0.95, 0.94),
      });
      let x = 40;
      for (let i = 0; i < headers.length; i++) {
        text(page, headers[i], x, y - 14, 8);
        x += widths[i];
      }
      y -= 29;
    };
    header();
    for (const row of values) {
      const cells = row.map((v, i) => wrap(v, widths[i] - 9, 8).slice(0, 4)),
        height = Math.max(22, ...cells.map((c) => c.length * 10 + 9));
      if (y - height < 45) {
        newPage();
        header();
      }
      let x = 40;
      for (let i = 0; i < cells.length; i++) {
        cells[i].forEach((line, j) => text(page, line, x, y - 11 - j * 10, 8));
        x += widths[i];
      }
      page.drawLine({
        start: { x: 35, y: y - height },
        end: { x: 807, y: y - height },
        thickness: 0.35,
        color: rgb(0.88, 0.89, 0.88),
      });
      y -= height;
    }
  };
  newPage();
  if (moduleName === "payroll") {
    for (const run of rows) {
      const lines = ((run.data.lines || []) as Data[]).filter(
        (l) => !employee || l.staffId === employee,
      );
      if (!lines.length) continue;
      if (y < 250) newPage();
      text(
        page,
        `${run.reference} · ${run.data.name} · ${run.status}`,
        35,
        y,
        11,
      );
      y -= 20;
      text(
        page,
        `Approval: ${run.data.approvedBy || "Pending"} · Payment reference: ${run.data.paymentReference || "Unpaid"}`,
        35,
        y,
        8,
      );
      y -= 18;
      table(
        [
          "Employee / staff ID",
          "Days",
          "Base",
          "Overtime",
          "Allowances",
          "Deductions",
          "Net",
        ],
        lines.map((l) => [
          `${l.name} · ${l.staffNumber}`,
          l.days,
          money(l.base),
          money(l.overtime),
          money(l.allowances),
          money(l.deductions),
          money(l.net),
        ]),
        [218, 48, 100, 100, 100, 100, 106],
      );
      y -= 19;
      text(
        page,
        `Net pay: ${money(lines.reduce((n, l) => n + Number(l.net), 0))}`,
        35,
        y,
        11,
      );
      y -= 16;
      for (const line of wrap(
        "Formula: effective-dated rate × approved attendance + overtime × multiplier + approved allowances − approved deductions. Crew amount is paid once per period.",
        765,
        8,
      )) {
        text(page, line, 35, y, 8);
        y -= 11;
      }
      y -= 20;
    }
  } else if (moduleName === "daily-reports") {
    for (const report of rows) {
      if (y < 220) newPage();
      text(
        page,
        `${report.reference} · ${report.data.date} · ${report.data.shift} · ${report.status}`,
        35,
        y,
        11,
      );
      y -= 20;
      const site = report.siteId ? await record(report.siteId) : null;
      text(
        page,
        `Site: ${site?.data.name || "Project"} · Crew: ${report.data.manpower || report.data.crew || "—"} · Weather: ${report.data.weather || "—"}`,
        35,
        y,
        8,
      );
      y -= 18;
      const values = [];
      for (const line of (report.data.lines || []) as Data[]) {
        const item = await record(String(line.workItemId));
        values.push([
          item && visible(user, item) ? item.data.name : "Restricted work item",
          line.section,
          line.quantity,
          item?.data.unit || "—",
        ]);
      }
      table(
        ["Work item", "Section / chainage", "Quantity", "Unit"],
        values,
        [330, 242, 120, 80],
      );
      y -= 18;
      for (const field of modules["daily-reports"].fields.filter(
        (f) => f.type === "textarea",
      )) {
        if (!report.data[field.key]) continue;
        for (const line of wrap(
          `${field.label}: ${report.data[field.key]}`,
          760,
          8,
        )) {
          if (y < 50) newPage();
          text(page, line, 35, y, 8);
          y -= 12;
        }
      }
      const reviewer = report.data.approvedBy
        ? await db()
            .prepare("SELECT name FROM users WHERE id=?")
            .get(String(report.data.approvedBy))
        : null;
      if (y < 70) newPage();
      text(
        page,
        `Digital approval: ${reviewer?.name || "Pending"} · ${report.data.approvedAt || "—"}`,
        35,
        y,
        8,
      );
      y -= 28;
    }
  } else if (moduleName === "progress")
    table(
      [
        "Work item",
        "Unit",
        "Target",
        "Opening",
        "In period",
        "Cumulative",
        "Remaining",
        "Complete",
      ],
      flat.map((r) => [
        r.name,
        r.unit,
        r.target,
        r.opening,
        r.inPeriod,
        r.actual,
        r.remaining,
        `${Number(r.completion || 0).toFixed(2)}%`,
      ]),
      [210, 45, 80, 80, 80, 95, 95, 87],
    );
  else {
    const labels = new Map<string, string>();
    for (const r of rows) {
      for (const c of modules[moduleName as keyof typeof modules]?.columns ||
        []) {
        if (["site", "staff", "boq", "item"].includes(c.format || "")) {
          const id = String(
            c.key === "siteId" ? r.siteId : r.data[c.key] || "",
          );
          if (!labels.has(id)) {
            const source = await record(id);
            labels.set(
              id,
              source && visible(user, source)
                ? String(source.data.name || source.reference)
                : "Unavailable",
            );
          }
        }
      }
    }
    const config = modules[moduleName as keyof typeof modules];
    const columns = config?.columns || [];
    const selected = columns.slice(0, 6);
    const available = 772 - 100 - 80;
    const widths = [
      100,
      ...selected.map((c) =>
        c.key === "description" || c.key === "name"
          ? available / selected.length
          : available / selected.length,
      ),
      80,
    ];
    table(
      ["Reference", ...selected.map((c) => c.label), "Status"],
      rows.map((r) => [
        r.reference,
        ...selected.map((c) => {
          const value = c.key === "siteId" ? r.siteId : r.data[c.key];
          if (c.format === "money") return money(value);
          if (["site", "staff", "boq", "item"].includes(c.format || "")) {
            return labels.get(String(value)) || "—";
          }
          return value;
        }),
        r.status,
      ]),
      widths,
    );
  }
  if (!rows.length)
    text(page, "No authorized records match these filters.", 35, y, 11);
  return doc.save();
}
