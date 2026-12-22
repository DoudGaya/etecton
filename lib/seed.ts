import { insertRecord } from "./db";
import { today } from "./config";
import { randomBytes } from "node:crypto";
export async function seedSample() {
  const date = today();
  const back = (n: number) => {
    const d = new Date(`${date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const author = "sample-import";
  const a = await insertRecord(
    "sites",
    {
      name: "Section A · North corridor",
      location: "Dutse–Kiyawa Road, Jigawa",
      lead: "Ibrahim Musa",
      section: "CH 0+000 – 8+500",
      startDate: back(90),
      state: "Active",
    },
    null,
    author,
    "Approved",
  );
  const b = await insertRecord(
    "sites",
    {
      name: "Section B · South corridor",
      location: "Dutse–Kiyawa Road, Jigawa",
      lead: "Fatima Bello",
      section: "CH 8+500 – 17+000",
      startDate: back(70),
      state: "Active",
    },
    null,
    author,
    "Approved",
  );
  const c = await insertRecord(
    "sites",
    {
      name: "Main site & central store",
      location: "Dutse site compound",
      lead: "Yusuf Ahmed",
      section: "Site compound",
      startDate: back(95),
      state: "Active",
    },
    null,
    author,
    "Approved",
  );
  const boq = [
    await insertRecord(
      "boq",
      {
        code: "CIV-001",
        name: "IBD installation",
        package: "Drainage works",
        unit: "m",
        target: 15734,
        rate: 8500,
        startDate: back(90),
        endDate: back(-120),
        reason: "Sample baseline — confirm against approved contract",
      },
      a.id,
      author,
      "Approved",
    ),
    await insertRecord(
      "boq",
      {
        code: "CIV-002",
        name: "Stone pitching",
        package: "Slope protection",
        unit: "m²",
        target: 10395,
        rate: 6800,
        startDate: back(70),
        endDate: back(-120),
        reason: "Sample baseline — confirm against approved contract",
      },
      b.id,
      author,
      "Approved",
    ),
    await insertRecord(
      "boq",
      {
        code: "CIV-003",
        name: "Water descents & precast shells",
        package: "Drainage works",
        unit: "m",
        target: 3147,
        rate: 12500,
        startDate: back(70),
        endDate: back(-90),
        reason: "Sample baseline — confirm against approved contract",
      },
      a.id,
      author,
      "Approved",
    ),
  ];
  const materials = [
    await insertRecord(
      "inventory",
      {
        code: "MAT-001",
        name: "Portland cement · 50 kg",
        category: "Cement & concrete",
        unit: "bags",
        reorderLevel: 120,
        cost: 9500,
        supplier: "Northern Building Supplies",
        usageNorm: 0.45,
      },
      null,
      author,
      "Approved",
    ),
    await insertRecord(
      "inventory",
      {
        code: "MAT-002",
        name: "Sharp sand",
        category: "Aggregates",
        unit: "tonnes",
        reorderLevel: 20,
        cost: 16500,
        supplier: "Dutse Aggregates",
      },
      null,
      author,
      "Approved",
    ),
    await insertRecord(
      "inventory",
      {
        code: "MAT-003",
        name: "12 mm reinforcement bar",
        category: "Steel",
        unit: "units",
        reorderLevel: 80,
        cost: 6200,
        supplier: "Northern Steel",
      },
      null,
      author,
      "Approved",
    ),
    await insertRecord(
      "inventory",
      {
        code: "MAT-004",
        name: "Diesel · AGO",
        category: "Fuel",
        unit: "liters",
        reorderLevel: 250,
        cost: 1200,
        supplier: "Prime Energy",
      },
      null,
      author,
      "Approved",
    ),
  ];
  for (const site of [a, b, c])
    for (let i = 0; i < materials.length; i++)
      await insertRecord(
        "stock",
        {
          date: back(30),
          itemId: materials[i].id,
          type: "Receipt",
          quantity: i === 0 ? 600 : i === 1 ? 100 : i === 2 ? 400 : 1000,
          description: "Sample opening delivery",
          deliveryNote: "DEMO-DN-001",
        },
        site.id,
        author,
        "Approved",
      );
  for (let day = 27; day >= 0; day--) {
    for (let i = 0; i < boq.length; i++) {
      const site = i === 1 ? b : a;
      await insertRecord(
        "daily-reports",
        {
          date: back(day),
          shift: i === 2 ? "Night" : "Day",
          weather: day % 6 === 0 ? "Light rain" : "Clear",
          description:
            i === 0
              ? "Drain installation and jointing along the north corridor."
              : i === 1
                ? "Stone pitching and slope protection works."
                : "Precast shell installation and water descent works.",
          crew: "Site crew · 12 operatives",
          equipment: "Concrete mixer · 6 hours",
          safety: "Toolbox talk completed. No incidents.",
          lines: [
            {
              workItemId: boq[i].id,
              quantity:
                i === 0
                  ? 230 + (day % 5) * 17
                  : i === 1
                    ? 140 + (day % 3) * 15
                    : 35 + (day % 4) * 5,
              section: `CH ${day}+${i}00`,
            },
          ],
          blockers: day % 6 === 0 ? "Rain reduced afternoon production." : "",
        },
        site.id,
        author,
        day === 0 ? "Submitted" : "Approved",
      );
    }
    const category = ["Materials", "Labor", "Fuel", "Transport", "Equipment"][
      day % 5
    ];
    await insertRecord(
      "expenses",
      {
        date: back(day),
        description: [
          "Cement & concrete materials",
          "Site crew daily wages",
          "Diesel replenishment",
          "Material haulage",
          "Excavator hire",
        ][day % 5],
        vendor: [
          "Northern Building Supplies",
          "Site crew",
          "Prime Energy",
          "Musa Logistics",
          "Northern Plant Hire",
        ][day % 5],
        category,
        amount: 180000 + (day % 7) * 42000,
        paymentMethod: day % 4 === 0 ? "Cash" : "Bank transfer",
        workItemId: boq[day % 3].id,
        paymentReference: `DEMO-TXN-${day}`,
      },
      day % 2 === 0 ? a.id : b.id,
      author,
      day < 3 ? "Submitted" : day % 4 === 0 ? "Approved" : "Paid",
    );
  }
  const names = [
    "Ibrahim Musa",
    "Fatima Bello",
    "Yusuf Ahmed",
    "Amina Usman",
    "Emeka Okafor",
    "Abubakar Sani",
    "Grace Okeke",
    "Musa Lawal",
    "Zainab Aliyu",
    "Tunde Adebayo",
    "Hassan Umar",
    "Sarah John",
  ];
  for (let i = 0; i < names.length; i++) {
    const site = i % 2 === 0 ? a : b;
    const p = await insertRecord(
      "staff",
      {
        staffNumber: `ET-${String(i + 1).padStart(3, "0")}`,
        name: names[i],
        trade: [
          "Site supervisor",
          "Civil engineer",
          "Storekeeper",
          "Surveyor",
          "Mason",
          "Steel fixer",
        ][i % 6],
        phone: "",
        email: "",
        emergencyContact: "",
        employmentType: i < 4 ? "Permanent" : "Casual",
        startDate: back(90),
        payBasis: "Daily",
        rate: 6500 + (i % 4) * 1500,
        rateEffective: back(90),
        rates: [
          { effective: back(90), rate: 6500 + (i % 4) * 1500, basis: "Daily" },
        ],
        state: "Active",
        qrToken: randomBytes(24).toString("hex"),
      },
      site.id,
      author,
      "Approved",
    );
    for (let day = 6; day >= 0; day--)
      await insertRecord(
        "attendance",
        {
          date: back(day),
          staffId: p.id,
          state: i === 10 && day === 0 ? "Absent" : "Present",
          hours: i === 10 && day === 0 ? 0 : 8,
          overtime: i % 3 === 0 ? 1 : 0,
          notes: "Sample attendance",
        },
        site.id,
        author,
        day === 0 ? "Submitted" : "Approved",
      );
  }
  await insertRecord(
    "stock",
    {
      date: date,
      itemId: materials[0].id,
      type: "Issue",
      quantity: 520,
      workItemId: boq[0].id,
      crew: "Drainage crew",
      description: "Cement issued to drainage works",
    },
    a.id,
    author,
    "Approved",
  );
  await insertRecord(
    "stock",
    {
      date: date,
      itemId: materials[3].id,
      type: "Issue",
      quantity: 820,
      crew: "Plant team",
      description: "Daily plant fuel",
    },
    b.id,
    author,
    "Approved",
  );
  await insertRecord(
    "advances",
    {
      date: back(4),
      custodian: "Ibrahim Musa",
      description: "Site petty cash replenishment",
      amount: 350000,
      paymentReference: "DEMO-ADV-001",
    },
    a.id,
    author,
    "Paid",
  );
  await insertRecord(
    "procurement",
    {
      date: back(3),
      vendor: "Northern Building Supplies",
      description: "Portland cement · next phase delivery",
      amount: 4750000,
      dueDate: back(-3),
      itemId: materials[0].id,
      quantity: 500,
      notes: "Sample purchase order",
    },
    a.id,
    author,
    "Approved",
  );
  for (let i = 0; i < 3; i++)
    await insertRecord(
      "equipment",
      {
        code: `EQ-00${i + 1}`,
        name: [
          "CAT 320 excavator",
          "Concrete mixer · 350 L",
          "Site generator · 60 kVA",
        ][i],
        ownership: i === 0 ? "Hired" : "Owned",
        operator: ["Musa Lawal", "Tunde Adebayo", "Hassan Umar"][i],
        dailyRate: i === 0 ? 125000 : 0,
        serviceDate: back(-7 - i * 5),
        state: "In use",
        notes: "Sample equipment record",
      },
      [a, b, c][i].id,
      author,
      "Approved",
    );
  await insertRecord(
    "documents",
    {
      name: "Project mobilization & site handover",
      category: "Report",
      revision: "Rev 01",
      description:
        "Sample register entry. Upload the actual approved handover document.",
      shared: "Internal",
    },
    a.id,
    author,
    "Draft",
  );
}
