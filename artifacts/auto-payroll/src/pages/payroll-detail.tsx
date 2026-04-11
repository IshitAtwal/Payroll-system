import { useState } from "react";
import { useLocation, useParams } from "wouter";
import { useGetPayroll, useUpdatePayroll, getGetPayrollQueryKey, getListPayrollQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { ArrowLeft, Printer, Building2, CheckCircle2, Plus } from "lucide-react";
import { format } from "date-fns";
import { useToast } from "@/hooks/use-toast";

const BONUS_TYPES = ["Performance", "Festival", "Annual", "Referral", "Retention", "Other"];

export default function PayrollDetail() {
  const [, setLocation] = useLocation();
  const params = useParams();
  const id = parseInt(params.id as string, 10);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [bonusOpen, setBonusOpen] = useState(false);
  const [bonusAmount, setBonusAmount] = useState("");
  const [bonusType, setBonusType] = useState("Performance");

  const { data: payslip, isLoading } = useGetPayroll(id, {
    query: { enabled: !!id, queryKey: getGetPayrollQueryKey(id) }
  });

  const updateMutation = useUpdatePayroll({
    mutation: {
      onSuccess: () => {
        toast({ title: "Updated", description: "Payslip updated successfully." });
        queryClient.invalidateQueries({ queryKey: getGetPayrollQueryKey(id) });
        queryClient.invalidateQueries({ queryKey: getListPayrollQueryKey({}) });
        setBonusOpen(false);
      },
      onError: (err: any) => {
        toast({ title: "Error", description: err.error || "Failed to update.", variant: "destructive" });
      }
    }
  });

  const handleMarkAsPaid = () => updateMutation.mutate({ id, data: { status: "paid" } });

  const handleAddBonus = () => {
    const amount = parseFloat(bonusAmount);
    if (isNaN(amount) || amount <= 0) {
      toast({ title: "Invalid amount", description: "Please enter a valid bonus amount.", variant: "destructive" });
      return;
    }
    updateMutation.mutate({ id, data: { bonus: amount, bonusType } });
  };

  const fmt = (amount: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="h-8 w-8 rounded-full border-4 border-primary border-t-transparent animate-spin"></div>
      </div>
    );
  }

  if (!payslip) {
    return (
      <div className="text-center py-12">
        <h2 className="text-xl font-semibold">Payslip not found</h2>
        <Button variant="link" onClick={() => setLocation("/payroll")} className="mt-4">Return to Payroll</Button>
      </div>
    );
  }

  const detail = payslip as any;
  const bonus = Number(detail.bonus ?? 0);
  const allowance = Number(detail.allowance ?? 0);
  const taxDeduction = Number(detail.taxDeduction ?? 0);
  const pfDeduction = Number(detail.pfDeduction ?? 0);
  const healthDeduction = Number(detail.healthDeduction ?? 0);
  const leaveDeduction = Number(detail.leaveDeduction ?? 0);

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-in fade-in duration-500 pb-12">
      {/* Toolbar */}
      <div className="flex items-center justify-between print:hidden">
        <Button variant="outline" size="sm" onClick={() => setLocation("/payroll")} className="gap-2">
          <ArrowLeft className="h-4 w-4" />
          Back to List
        </Button>
        <div className="flex gap-2">
          {payslip.status === "pending" && (
            <>
              <Button
                variant="outline"
                className="gap-2 border-blue-200 text-blue-600 hover:bg-blue-50"
                onClick={() => { setBonusAmount(""); setBonusOpen(true); }}
              >
                <Plus className="h-4 w-4" />
                Add Bonus
              </Button>
              <Button
                variant="default"
                className="gap-2 bg-emerald-600 hover:bg-emerald-700"
                onClick={handleMarkAsPaid}
                disabled={updateMutation.isPending}
              >
                <CheckCircle2 className="h-4 w-4" />
                Mark as Paid
              </Button>
            </>
          )}
          <Button variant="outline" onClick={() => window.print()} className="gap-2">
            <Printer className="h-4 w-4" />
            Print
          </Button>
        </div>
      </div>

      {/* Payslip Card */}
      <Card className="print:shadow-none print:border-none shadow-lg border-gray-200 dark:border-gray-800 overflow-hidden bg-white dark:bg-gray-950">
        <div className="h-4 bg-primary print:bg-gray-800"></div>
        <CardContent className="p-8 md:p-12">

          {/* Header */}
          <div className="flex justify-between items-start mb-10 border-b pb-8 border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 bg-primary/10 rounded-xl flex items-center justify-center">
                <Building2 className="h-6 w-6 text-primary" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Auto Payroll</h1>
                <p className="text-sm text-muted-foreground">Official Payslip</p>
              </div>
            </div>
            <div className="text-right">
              <h2 className="text-lg font-semibold uppercase tracking-wider text-muted-foreground">
                {format(new Date(payslip.year, payslip.month - 1), "MMMM yyyy")}
              </h2>
              <div className="mt-2">
                <Badge
                  variant={payslip.status === "paid" ? "default" : "outline"}
                  className={`print:text-black print:border-black ${payslip.status === "pending" ? "text-amber-600 border-amber-200" : "bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-100"}`}
                >
                  {payslip.status === "paid" ? "Paid" : "Pending"}
                </Badge>
              </div>
              {payslip.paidAt && (
                <p className="text-xs text-muted-foreground mt-1">Paid on {format(new Date(payslip.paidAt), "MMM d, yyyy")}</p>
              )}
            </div>
          </div>

          {/* Employee + Attendance */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-10">
            <div>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4 border-b pb-2">Employee Information</h3>
              <div className="space-y-2 text-sm">
                <Row label="Name" value={payslip.employeeName} />
                <Row label="Employee ID" value={`EMP-${payslip.employeeId.toString().padStart(4, "0")}`} mono />
                <Row label="Department" value={payslip.department} />
                {detail.employeePhone && <Row label="Phone" value={detail.employeePhone} />}
                {detail.employeeTaxId && <Row label="Tax / PAN ID" value={detail.employeeTaxId} mono />}
                {detail.employeeBankAccount && <Row label="Bank Account" value={detail.employeeBankAccount} mono />}
              </div>
            </div>

            {detail.attendanceBreakdown && (
              <div>
                <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4 border-b pb-2">Attendance Summary</h3>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <StatBadge label="Present" value={`${detail.attendanceBreakdown.present} days`} color="emerald" />
                  <StatBadge label="Absent" value={`${detail.attendanceBreakdown.absent} days`} color="rose" />
                  <StatBadge label="Half Day" value={`${detail.attendanceBreakdown.halfDay} days`} color="amber" />
                  <StatBadge label="Leave" value={`${detail.attendanceBreakdown.leave} days`} color="blue" />
                </div>
                <div className="mt-3 pt-2 border-t border-gray-100 dark:border-gray-800 flex justify-between text-sm font-medium">
                  <span>Working Days</span>
                  <span className="font-bold">{payslip.daysWorked} / {payslip.totalDays}</span>
                </div>
              </div>
            )}
          </div>

          {/* Earnings */}
          <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4 border-b pb-2">Earnings</h3>
          <div className="bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-100 dark:border-gray-800 overflow-hidden mb-6 print:bg-white print:border-black print:border">
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              <SalaryRow label="Base Salary (Pro-rated)" sublabel={`${payslip.daysWorked}/${payslip.totalDays} working days`} value={fmt(payslip.baseSalary)} />
              {allowance > 0 && <SalaryRow label="Monthly Allowance" sublabel="Housing / Transport" value={fmt(allowance)} />}
              {bonus > 0 && <SalaryRow label={`Bonus${detail.bonusType ? ` (${detail.bonusType})` : ""}`} sublabel="One-time payment" value={fmt(bonus)} highlight />}
            </div>
            <div className="bg-gray-100 dark:bg-gray-800 px-6 py-3 flex justify-between items-center">
              <span className="text-sm font-semibold">Gross Earnings</span>
              <span className="text-sm font-bold">{fmt(payslip.grossSalary + bonus)}</span>
            </div>
          </div>

          {/* Deductions */}
          <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4 border-b pb-2">Deductions</h3>
          <div className="bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-100 dark:border-gray-800 overflow-hidden mb-8 print:bg-white print:border-black print:border">
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              <DeductionRow label="Income Tax" sublabel="Progressive tax on gross salary" value={fmt(taxDeduction)} />
              <DeductionRow label="Provident Fund (PF)" sublabel="5% of gross salary" value={fmt(pfDeduction)} />
              <DeductionRow label="Health Insurance" sublabel="1.5% of gross salary" value={fmt(healthDeduction)} />
              {leaveDeduction > 0 && <DeductionRow label="Unpaid Leave / Absences" sublabel="Pro-rated deduction" value={fmt(leaveDeduction)} />}
            </div>
            <div className="bg-gray-100 dark:bg-gray-800 px-6 py-3 flex justify-between items-center">
              <span className="text-sm font-semibold">Total Deductions</span>
              <span className="text-sm font-bold text-red-600">-{fmt(payslip.deductions)}</span>
            </div>
          </div>

          {/* Net Pay */}
          <div className="rounded-lg bg-primary/5 dark:bg-primary/10 border border-primary/20 p-6 flex justify-between items-center print:border-black print:border-2">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold mb-1">Net Pay</p>
              <p className="text-sm text-muted-foreground">After all deductions</p>
            </div>
            <span className="text-3xl font-bold text-primary print:text-black">{fmt(payslip.netSalary)}</span>
          </div>

          <div className="text-center mt-10 text-xs text-muted-foreground">
            <p>This is a system-generated document and does not require a physical signature.</p>
          </div>
        </CardContent>
      </Card>

      {/* Add Bonus Dialog */}
      <Dialog open={bonusOpen} onOpenChange={setBonusOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Bonus</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Bonus Type</Label>
              <Select value={bonusType} onValueChange={setBonusType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BONUS_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bonusAmt">Amount (USD)</Label>
              <Input
                id="bonusAmt"
                type="number"
                min="0"
                step="100"
                placeholder="e.g. 500"
                value={bonusAmount}
                onChange={e => setBonusAmount(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBonusOpen(false)}>Cancel</Button>
            <Button onClick={handleAddBonus} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? "Saving..." : "Add Bonus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid grid-cols-3">
      <span className="text-muted-foreground">{label}</span>
      <span className={`col-span-2 font-medium ${mono ? "font-mono text-xs" : ""}`}>{value}</span>
    </div>
  );
}

function StatBadge({ label, value, color }: { label: string; value: string; color: string }) {
  const colors: Record<string, string> = {
    emerald: "text-emerald-600 dark:text-emerald-400",
    rose: "text-rose-600 dark:text-rose-400",
    amber: "text-amber-600 dark:text-amber-400",
    blue: "text-blue-600 dark:text-blue-400",
  };
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-medium ${colors[color]}`}>{value}</span>
    </div>
  );
}

function SalaryRow({ label, sublabel, value, highlight }: { label: string; sublabel?: string; value: string; highlight?: boolean }) {
  return (
    <div className={`px-6 py-3 flex justify-between items-center ${highlight ? "bg-blue-50 dark:bg-blue-900/20" : ""}`}>
      <div>
        <p className="text-sm font-medium">{label}</p>
        {sublabel && <p className="text-xs text-muted-foreground">{sublabel}</p>}
      </div>
      <span className={`text-sm font-medium ${highlight ? "text-blue-600 dark:text-blue-400" : ""}`}>{value}</span>
    </div>
  );
}

function DeductionRow({ label, sublabel, value }: { label: string; sublabel?: string; value: string }) {
  return (
    <div className="px-6 py-3 flex justify-between items-center">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {sublabel && <p className="text-xs text-muted-foreground">{sublabel}</p>}
      </div>
      <span className="text-sm font-medium text-red-600 dark:text-red-400">-{value}</span>
    </div>
  );
}
