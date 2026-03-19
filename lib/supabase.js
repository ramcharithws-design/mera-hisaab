import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

export { supabase };

// ─── Helper: get start and end of any date ───────────────────────────────────
function getDayRange(dateStr) {
  // dateStr: "YYYY-MM-DD" or Date object
  const date = dateStr ? new Date(dateStr) : new Date();
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return { start: start.toISOString(), end: end.toISOString() };
}

// ─── Sales ───────────────────────────────────────────────────────────────────

export async function recordSale(data, language) {
  const { error } = await supabase.from("sales").insert([
    { item: data.item, quantity: data.quantity || null, unit: data.unit || null, amount: data.amount, language }
  ]);
  if (error) throw error;
  return true;
}

export async function getSalesByDate(dateStr) {
  const { start, end } = getDayRange(dateStr);
  const { data, error } = await supabase
    .from("sales").select("*")
    .gte("created_at", start)
    .lte("created_at", end)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

// ─── Expenses ────────────────────────────────────────────────────────────────

export async function recordExpense(data, language) {
  const { error } = await supabase.from("expenses").insert([
    { item: data.item, amount: data.amount, language }
  ]);
  if (error) throw error;
  return true;
}

export async function getExpensesByDate(dateStr) {
  const { start, end } = getDayRange(dateStr);
  const { data, error } = await supabase
    .from("expenses").select("*")
    .gte("created_at", start)
    .lte("created_at", end)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

// ─── Customer ────────────────────────────────────────────────────────────────

export async function getCustomerHistory(name) {
  const { data: customers } = await supabase
    .from("customers").select("*").ilike("name", `%${name}%`).limit(1);
  if (!customers || customers.length === 0) return null;
  const customer = customers[0];
  const { data: transactions } = await supabase
    .from("customer_transactions").select("*")
    .eq("customer_id", customer.id)
    .order("created_at", { ascending: false }).limit(10);
  return { customer, transactions: transactions || [] };
}

// ─── Summary (today by default, or any date) ─────────────────────────────────

export async function getDailySummary(dateStr) {
  const { start, end } = getDayRange(dateStr);
  const { data: sales } = await supabase.from("sales").select("amount")
    .gte("created_at", start).lte("created_at", end);
  const { data: expenses } = await supabase.from("expenses").select("amount")
    .gte("created_at", start).lte("created_at", end);
  const totalSales = sales?.reduce((sum, s) => sum + s.amount, 0) || 0;
  const totalExpenses = expenses?.reduce((sum, e) => sum + e.amount, 0) || 0;
  return { totalSales, totalExpenses, profit: totalSales - totalExpenses };
}

// ─── Weekly Report ───────────────────────────────────────────────────────────

export async function getWeeklyReport() {
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  const weekAgoISO = weekAgo.toISOString();
  const { data: sales } = await supabase.from("sales").select("amount, item").gte("created_at", weekAgoISO);
  const { data: expenses } = await supabase.from("expenses").select("amount").gte("created_at", weekAgoISO);
  const totalSales = sales?.reduce((sum, s) => sum + s.amount, 0) || 0;
  const totalExpenses = expenses?.reduce((sum, e) => sum + e.amount, 0) || 0;
  return { totalSales, totalExpenses, profit: totalSales - totalExpenses, salesCount: sales?.length || 0 };
}

// ─── Udhaar ──────────────────────────────────────────────────────────────────

export async function recordUdhaar(customerName, amount, item = null) {
  const { error } = await supabase.from("udhaar").insert([
    { customer_name: customerName, type: "given", amount, item }
  ]);
  if (error) throw error;
  return true;
}

export async function recordUdhaarPayment(customerName, amount) {
  const { error } = await supabase.from("udhaar").insert([
    { customer_name: customerName, type: "payment", amount }
  ]);
  if (error) throw error;
  return true;
}

export async function getUdhaarBalance(customerName) {
  const { data, error } = await supabase
    .from("udhaar").select("*")
    .ilike("customer_name", `%${customerName}%`)
    .order("created_at", { ascending: false });
  if (error) throw error;
  if (!data || data.length === 0) return null;
  const given = data.filter(r => r.type === "given").reduce((sum, r) => sum + r.amount, 0);
  const paid = data.filter(r => r.type === "payment").reduce((sum, r) => sum + r.amount, 0);
  return { customerName: data[0].customer_name, given, paid, balance: given - paid, transactions: data };
}

export async function getAllUdhaarSummary() {
  const { data, error } = await supabase
    .from("udhaar").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  if (!data || data.length === 0) return [];
  const map = {};
  for (const row of data) {
    const key = row.customer_name.toLowerCase();
    if (!map[key]) {
      map[key] = { customerName: row.customer_name, given: 0, paid: 0, lastEntry: row.created_at };
    }
    if (row.type === "given") map[key].given += row.amount;
    else if (row.type === "payment") map[key].paid += row.amount;
  }
  return Object.values(map)
    .map(c => ({ ...c, balance: c.given - c.paid }))
    .filter(c => c.balance > 0)
    .sort((a, b) => b.balance - a.balance);
}
