import { useState } from "react";
import { useListAttendance, useListEmployees, useCreateAttendance, useUpdateAttendance, useDeleteAttendance, getListAttendanceQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { format, subMonths, addMonths } from "date-fns";
import { CalendarClock, Filter, ChevronLeft, ChevronRight, Plus, Pencil, Trash2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { AttendanceStatus } from "@workspace/api-client-react/src/generated/api.schemas";

export default function Attendance() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("all");
  
  const month = currentDate.getMonth() + 1;
  const year = currentDate.getFullYear();
  
  const { data: employees } = useListEmployees();
  const { data: attendanceRecords, isLoading } = useListAttendance({
    month,
    year,
    employeeId: selectedEmployeeId !== "all" ? parseInt(selectedEmployeeId, 10) : undefined
  }, { query: { queryKey: getListAttendanceQueryKey({ month, year, employeeId: selectedEmployeeId !== "all" ? parseInt(selectedEmployeeId, 10) : undefined }) } });

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editRecord, setEditRecord] = useState<any>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const [formData, setFormData] = useState({
    employeeId: "",
    date: format(new Date(), "yyyy-MM-dd"),
    status: "present" as AttendanceStatus,
    checkIn: "09:00",
    checkOut: "17:00",
    hoursWorked: "8",
    notes: ""
  });

  const resetForm = () => {
    setFormData({
      employeeId: "",
      date: format(new Date(), "yyyy-MM-dd"),
      status: "present",
      checkIn: "09:00",
      checkOut: "17:00",
      hoursWorked: "8",
      notes: ""
    });
  };

  const handlePrevMonth = () => setCurrentDate(subMonths(currentDate, 1));
  const handleNextMonth = () => setCurrentDate(addMonths(currentDate, 1));

  const createMutation = useCreateAttendance({
    mutation: {
      onSuccess: () => {
        toast({ title: "Record added", description: "Attendance record created successfully." });
        queryClient.invalidateQueries({ queryKey: getListAttendanceQueryKey() });
        setIsAddOpen(false);
        resetForm();
      },
      onError: (err: any) => {
        toast({ title: "Error", description: err.error || "Failed to create record.", variant: "destructive" });
      }
    }
  });

  const updateMutation = useUpdateAttendance({
    mutation: {
      onSuccess: () => {
        toast({ title: "Record updated", description: "Attendance record modified successfully." });
        queryClient.invalidateQueries({ queryKey: getListAttendanceQueryKey() });
        setIsEditOpen(false);
        setEditRecord(null);
      },
      onError: (err: any) => {
        toast({ title: "Error", description: err.error || "Failed to update record.", variant: "destructive" });
      }
    }
  });

  const deleteMutation = useDeleteAttendance({
    mutation: {
      onSuccess: () => {
        toast({ title: "Record deleted", description: "Attendance record removed successfully." });
        queryClient.invalidateQueries({ queryKey: getListAttendanceQueryKey() });
        setDeleteId(null);
      },
      onError: (err: any) => {
        toast({ title: "Error", description: err.error || "Failed to delete record.", variant: "destructive" });
      }
    }
  });

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.employeeId) return;

    createMutation.mutate({
      data: {
        employeeId: parseInt(formData.employeeId, 10),
        date: formData.date,
        status: formData.status,
        checkIn: formData.status === "present" || formData.status === "half_day" ? formData.checkIn : null,
        checkOut: formData.status === "present" || formData.status === "half_day" ? formData.checkOut : null,
        hoursWorked: formData.status === "present" || formData.status === "half_day" ? parseFloat(formData.hoursWorked) : null,
        notes: formData.notes || null
      }
    });
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRecord) return;

    updateMutation.mutate({
      id: editRecord.id,
      data: {
        status: formData.status,
        checkIn: formData.status === "present" || formData.status === "half_day" ? formData.checkIn : null,
        checkOut: formData.status === "present" || formData.status === "half_day" ? formData.checkOut : null,
        hoursWorked: formData.status === "present" || formData.status === "half_day" ? parseFloat(formData.hoursWorked) : null,
        notes: formData.notes || null
      }
    });
  };

  const openEditModal = (record: any) => {
    setEditRecord(record);
    setFormData({
      employeeId: record.employeeId.toString(),
      date: format(new Date(record.date), "yyyy-MM-dd"),
      status: record.status,
      checkIn: record.checkIn || "09:00",
      checkOut: record.checkOut || "17:00",
      hoursWorked: record.hoursWorked?.toString() || "8",
      notes: record.notes || ""
    });
    setIsEditOpen(true);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "present": return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/50";
      case "absent": return "bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-400 border-rose-200 dark:border-rose-800/50";
      case "half_day": return "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400 border-amber-200 dark:border-amber-800/50";
      case "leave": return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 border-blue-200 dark:border-blue-800/50";
      default: return "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300";
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">Attendance</h2>
          <p className="text-muted-foreground mt-1">Track employee daily presence and leaves.</p>
        </div>
        
        <Dialog open={isAddOpen} onOpenChange={(open) => { setIsAddOpen(open); if(!open) resetForm(); }}>
          <DialogTrigger asChild>
            <Button className="shrink-0 gap-2">
              <Plus className="h-4 w-4" />
              Log Attendance
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Log Attendance Record</DialogTitle>
              <DialogDescription>Add a manual entry for an employee.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleAddSubmit} className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2 col-span-2">
                  <Label>Employee</Label>
                  <Select value={formData.employeeId} onValueChange={(val) => setFormData({...formData, employeeId: val})}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select employee" />
                    </SelectTrigger>
                    <SelectContent>
                      {employees?.map(emp => (
                        <SelectItem key={emp.id} value={emp.id.toString()}>{emp.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="space-y-2 col-span-1">
                  <Label>Date</Label>
                  <Input type="date" value={formData.date} onChange={(e) => setFormData({...formData, date: e.target.value})} required />
                </div>
                
                <div className="space-y-2 col-span-1">
                  <Label>Status</Label>
                  <Select value={formData.status} onValueChange={(val: any) => setFormData({...formData, status: val})}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="present">Present</SelectItem>
                      <SelectItem value="absent">Absent</SelectItem>
                      <SelectItem value="half_day">Half Day</SelectItem>
                      <SelectItem value="leave">Leave</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {(formData.status === "present" || formData.status === "half_day") && (
                  <>
                    <div className="space-y-2 col-span-1">
                      <Label>Check In</Label>
                      <Input type="time" value={formData.checkIn} onChange={(e) => setFormData({...formData, checkIn: e.target.value})} />
                    </div>
                    <div className="space-y-2 col-span-1">
                      <Label>Check Out</Label>
                      <Input type="time" value={formData.checkOut} onChange={(e) => setFormData({...formData, checkOut: e.target.value})} />
                    </div>
                    <div className="space-y-2 col-span-2">
                      <Label>Hours Worked</Label>
                      <Input type="number" step="0.5" value={formData.hoursWorked} onChange={(e) => setFormData({...formData, hoursWorked: e.target.value})} />
                    </div>
                  </>
                )}
                
                <div className="space-y-2 col-span-2">
                  <Label>Notes (Optional)</Label>
                  <Textarea value={formData.notes} onChange={(e) => setFormData({...formData, notes: e.target.value})} rows={2} />
                </div>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={createMutation.isPending || !formData.employeeId}>
                  {createMutation.isPending ? "Saving..." : "Save Record"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Card className="border-gray-200 dark:border-gray-800 shadow-sm">
        <CardHeader className="pb-3 border-b border-gray-100 dark:border-gray-800 bg-gray-50/30 dark:bg-gray-900/30">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" className="h-8 w-8 rounded-full" onClick={handlePrevMonth}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <h3 className="text-lg font-semibold w-40 text-center">
                {format(currentDate, "MMMM yyyy")}
              </h3>
              <Button variant="outline" size="icon" className="h-8 w-8 rounded-full" onClick={handleNextMonth}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <Select value={selectedEmployeeId} onValueChange={setSelectedEmployeeId}>
                <SelectTrigger className="w-[200px] h-9">
                  <SelectValue placeholder="Filter by employee" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Employees</SelectItem>
                  {employees?.map(emp => (
                    <SelectItem key={emp.id} value={emp.id.toString()}>{emp.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 flex flex-col items-center justify-center space-y-4">
              <div className="h-8 w-8 rounded-full border-4 border-primary border-t-transparent animate-spin"></div>
              <p className="text-sm text-muted-foreground">Loading records...</p>
            </div>
          ) : attendanceRecords && attendanceRecords.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Employee</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Time In</TableHead>
                    <TableHead>Time Out</TableHead>
                    <TableHead className="text-right">Hours</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {attendanceRecords.map((record) => (
                    <TableRow key={record.id} className="group hover:bg-gray-50 dark:hover:bg-gray-900/50">
                      <TableCell className="whitespace-nowrap">
                        <div className="font-medium">{format(new Date(record.date), "MMM d, yyyy")}</div>
                        <div className="text-xs text-muted-foreground">{format(new Date(record.date), "EEEE")}</div>
                      </TableCell>
                      <TableCell className="font-medium">{record.employeeName}</TableCell>
                      <TableCell>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${getStatusColor(record.status)} capitalize`}>
                          {record.status.replace('_', ' ')}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{record.checkIn || '-'}</TableCell>
                      <TableCell className="text-muted-foreground">{record.checkOut || '-'}</TableCell>
                      <TableCell className="text-right font-medium">{record.hoursWorked || '-'}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => openEditModal(record)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30" onClick={() => setDeleteId(record.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 px-4 text-center text-muted-foreground">
              <CalendarClock className="h-12 w-12 text-gray-300 dark:text-gray-700 mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-1">No attendance records found</h3>
              <p className="text-sm max-w-sm">
                There are no attendance entries for this period. Try changing the date range or log a new record.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Attendance</DialogTitle>
            <DialogDescription>Modify record for {editRecord?.employeeName} on {editRecord && format(new Date(editRecord.date), "MMM d, yyyy")}.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 col-span-2">
                <Label>Status</Label>
                <Select value={formData.status} onValueChange={(val: any) => setFormData({...formData, status: val})}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="present">Present</SelectItem>
                    <SelectItem value="absent">Absent</SelectItem>
                    <SelectItem value="half_day">Half Day</SelectItem>
                    <SelectItem value="leave">Leave</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {(formData.status === "present" || formData.status === "half_day") && (
                <>
                  <div className="space-y-2 col-span-1">
                    <Label>Check In</Label>
                    <Input type="time" value={formData.checkIn} onChange={(e) => setFormData({...formData, checkIn: e.target.value})} />
                  </div>
                  <div className="space-y-2 col-span-1">
                    <Label>Check Out</Label>
                    <Input type="time" value={formData.checkOut} onChange={(e) => setFormData({...formData, checkOut: e.target.value})} />
                  </div>
                  <div className="space-y-2 col-span-2">
                    <Label>Hours Worked</Label>
                    <Input type="number" step="0.5" value={formData.hoursWorked} onChange={(e) => setFormData({...formData, hoursWorked: e.target.value})} />
                  </div>
                </>
              )}
              
              <div className="space-y-2 col-span-2">
                <Label>Notes (Optional)</Label>
                <Textarea value={formData.notes} onChange={(e) => setFormData({...formData, notes: e.target.value})} rows={2} />
              </div>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Record?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this attendance entry? This will affect payroll calculations.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={(e) => {
                e.preventDefault();
                if (deleteId) deleteMutation.mutate({ id: deleteId });
              }}
              className="bg-red-600 hover:bg-red-700 focus:ring-red-600 text-white"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
