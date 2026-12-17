const base = process.argv[2];
const count = Number(process.argv[3] ?? 15);
const KINDS = ["міський", "гірський", "електро", "дитячий"];
const two = (n) => String(n).padStart(2, "0");

async function post(path, body) {
  const r = await fetch(base + path, {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.ADMIN_TOKEN}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (r.status !== 201) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

for (let i = 1; i <= count; i++) {
  const rate = 40 + ((i * 29) % 320);
  const bike = await post("/api/bikes", {
    code: `BIKE-${String(i).padStart(3, "0")}`,
    kind: KINDS[i % 4],
    frame_cm: 36 + (i % 25),
    hourly_rate: rate,
    in_service: i % 5 === 0,
    last_service: `2026-${two(1 + (i % 11))}-15`,
  });

  for (let k = 0; k < 3; k++) {
    const minutes = 30 + ((i * 25 + k * 45) % 240);
    await post(`/api/bikes/${bike.id}/rentals`, {
      started_at: `2026-${two(1 + ((i + k) % 12))}-10T10:00:00Z`,
      minutes,
      amount: Math.round((rate * (minutes / 60)) * 100) / 100,
    });
  }
}

console.log(`створено ${count} велосипедів і ${count * 3} оренд`);