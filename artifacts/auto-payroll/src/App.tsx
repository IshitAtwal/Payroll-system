import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";
import NotFound from "@/pages/not-found";
import Login from "@/pages/login";
import Dashboard from "@/pages/dashboard";
import Employees from "@/pages/employees";
import EmployeeForm from "@/pages/employee-form";
import Attendance from "@/pages/attendance";
import Payroll from "@/pages/payroll";
import PayrollDetail from "@/pages/payroll-detail";
import Reports from "@/pages/reports";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <Switch>
      <Route path="/login" component={Login} />
      <Route path="/employees/add">
        <Layout><EmployeeForm /></Layout>
      </Route>
      <Route path="/employees/:id">
        <Layout><EmployeeForm /></Layout>
      </Route>
      <Route path="/employees">
        <Layout><Employees /></Layout>
      </Route>
      <Route path="/attendance">
        <Layout><Attendance /></Layout>
      </Route>
      <Route path="/payroll/:id">
        <Layout><PayrollDetail /></Layout>
      </Route>
      <Route path="/payroll">
        <Layout><Payroll /></Layout>
      </Route>
      <Route path="/reports">
        <Layout><Reports /></Layout>
      </Route>
      <Route path="/">
        <Layout><Dashboard /></Layout>
      </Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;