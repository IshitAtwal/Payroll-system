import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useListPayroll, useGeneratePayroll, getListPayrollQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { format, subMonths, addMonths } from "date-fns";
import { Banknote, ChevronLeft, ChevronRight, Play, FileText } from "lucide-react";

export default function Payroll() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const [currentDate, setCurrentDate] = useState(new Date());
  const month = currentDate.getMonth() + 1;
  const year = currentDate.getFullYear();
  
  const { data: payrolls, isLoading } = useListPayroll({
    month,
    year
  }, { query: { queryKey: getListPayrollQueryKey({ month, year }) } });

  const handlePrevMonth = () => setCurrentDate(subMonths(currentDate, 1));
  const handleNextMonth = () => setCurrentDate(addMonths(currentDate, 1));

  const generateMutation = useGeneratePayroll({
    mutation: {
      onSuccess: () => {
        toast({ title: "Payroll Generated", description: `Payroll for ${format(currentDate, "MMMM yyyy")} has been processed successfully.` });
        queryClient.invalidateQueries({ queryKey: getListPayrollQueryKey({ month, year }) });
      },
      onError: (err: any) => {
        toast({ title: "Generation failed", description: err.error || "Failed to generate payroll.", variant: "destructive" });
      }
    }
  });

  const handleGenerate = () => {
    generateMutation.mutate({ data: { month, year } });
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const totalNet = payrolls?.reduce((acc, curr) => acc + curr.netSalary, 0) || 0;
  const pendingCount = payrolls?.filter(p => p.status === 'pending').length || 0;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">Payroll Runs</h2>
          <p className="text-muted-foreground mt-1">Generate and manage monthly salary disbursements.</p>
        </div>
        <Button 
          onClick={handleGenerate} 
          disabled={generateMutation.isPending}
          className="shrink-0 gap-2 bg-emerald-600 hover:bg-emerald-700 text-white border-none"
        >
          <Play className="h-4 w-4 fill-current" />
          {generateMutation.isPending ? "Processing..." : `Run ${format(currentDate, "MMMM")} Payroll`}
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3 mb-6">
        <Card className="shadow-sm border-gray-200 dark:border-gray-800">
          <CardContent className="p-6">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-muted-foreground">Total Disbursement</span>
              <span className="text-3xl font-bold">{formatCurrency(totalNet)}</span>
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-sm border-gray-200 dark:border-gray-800">
          <CardContent className="p-6">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-muted-foreground">Processed Payslips</span>
              <span className="text-3xl font-bold">{payrolls?.length || 0}</span>
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-sm border-gray-200 dark:border-gray-800">
          <CardContent className="p-6">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-muted-foreground">Pending Payments</span>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-amber-600 dark:text-amber-500">{pendingCount}</span>
                {pendingCount > 0 && <span className="text-sm text-amber-600/70 dark:text-amber-500/70">action required</span>}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-gray-200 dark:border-gray-800 shadow-sm">
        <CardHeader className="pb-3 border-b border-gray-100 dark:border-gray-800 bg-gray-50/30 dark:bg-gray-900/30">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" className="h-8 w-8 rounded-full" onClick={handlePrevMonth}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <h3 className="text-lg font-semibold w-48 text-center">
                {format(currentDate, "MMMM yyyy")}
              </h3>
              <Button variant="outline" size="icon" className="h-8 w-8 rounded-full" onClick={handleNextMonth}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
             <div className="p-8 flex flex-col items-center justify-center space-y-4">
              <div className="h-8 w-8 rounded-full border-4 border-primary border-t-transparent animate-spin"></div>
              <p className="text-sm text-muted-foreground">Loading payroll data...</p>
            </div>
          ) : payrolls && payrolls.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead className="text-center">Attendance</TableHead>
                    <TableHead className="text-right">Gross Salary</TableHead>
                    <TableHead className="text-right text-red-500">Deductions</TableHead>
                    <TableHead className="text-right font-bold">Net Salary</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payrolls.map((payroll) => (
                    <TableRow key={payroll.id} className="group hover:bg-gray-50 dark:hover:bg-gray-900/50">
                      <TableCell>
                        <div className="font-medium text-foreground">{payroll.employeeName}</div>
                        <div className="text-xs text-muted-foreground">{payroll.department}</div>
                      </TableCell>
                      <TableCell className="text-center">
                        <span className="text-sm font-medium">{payroll.daysWorked}</span>
                        <span className="text-xs text-muted-foreground">/{payroll.totalDays}</span>
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {formatCurrency(payroll.grossSalary)}
                      </TableCell>
                      <TableCell className="text-right text-red-500/80">
                        -{formatCurrency(payroll.deductions)}
                      </TableCell>
                      <TableCell className="text-right font-bold text-foreground">
                        {formatCurrency(payroll.netSalary)}
                      </TableCell>
                      <TableCell>
                        <Badge 
                          variant={payroll.status === 'paid' ? 'default' : 'outline'} 
                          className={payroll.status === 'pending' ? 'text-amber-600 border-amber-200 bg-amber-50 dark:text-amber-400 dark:border-amber-900/50 dark:bg-amber-900/20' : ''}
                        >
                          {payroll.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" className="gap-2" onClick={() => setLocation(`/payroll/${payroll.id}`)}>
                          <FileText className="h-4 w-4" />
                          Payslip
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 px-4 text-center text-muted-foreground">
              <Banknote className="h-12 w-12 text-gray-300 dark:text-gray-700 mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-1">No payroll data</h3>
              <p className="text-sm max-w-sm mb-4">
                Payroll has not been generated for this month yet.
              </p>
              <Button onClick={handleGenerate} disabled={generateMutation.isPending}>
                Generate Now
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
