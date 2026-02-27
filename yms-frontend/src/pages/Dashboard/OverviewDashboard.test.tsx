import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { OverviewDashboard } from './OverviewDashboard';

test('renders overview dashboard header', () => {
  render(<OverviewDashboard />);
  const headerElement = screen.getByText(/Overview Dashboard/i);
  expect(headerElement).toBeInTheDocument();
});

test('renders overview dashboard subtitle', () => {
  render(<OverviewDashboard />);
  const subtitleElement = screen.getByText(/Operational visibility across yard, gates, docks, and appointments/i);
  expect(subtitleElement).toBeInTheDocument();
});

test('renders trucks in yard kpi', () => {
  render(<OverviewDashboard />);
  const kpiElement = screen.getByText(/Trucks in Yard/i);
  expect(kpiElement).toBeInTheDocument();
});

test('renders available yard slots kpi', () => {
  render(<OverviewDashboard />);
  const kpiElement = screen.getByText(/Available Yard Slots/i);
  expect(kpiElement).toBeInTheDocument();
});

test('renders recent gate activities kpi', () => {
  render(<OverviewDashboard />);
  const kpiElement = screen.getByText(/Recent Gate Activities/i);
  expect(kpiElement).toBeInTheDocument();
});

test('renders available docks kpi', () => {
  render(<OverviewDashboard />);
  const kpiElement = screen.getByText(/Available Docks/i);
  expect(kpiElement).toBeInTheDocument();
});

test('renders upcoming appointments kpi', () => {
  render(<OverviewDashboard />);
  const kpiElement = screen.getByText(/Upcoming Appointments/i);
  expect(kpiElement).toBeInTheDocument();
});

test('renders yard map overview card', () => {
  render(<OverviewDashboard />);
  const cardElement = screen.getByText(/Yard Map Overview/i);
  expect(cardElement).toBeInTheDocument();
});

test('renders vehicles list card', () => {
  render(<OverviewDashboard />);
  const cardElement = screen.getByText(/Vehicles List/i);
  expect(cardElement).toBeInTheDocument();
});

test('renders yard capacity card', () => {
  render(<OverviewDashboard />);
  const cardElement = screen.getByText(/Yard Capacity/i);
  expect(cardElement).toBeInTheDocument();
});

test('renders appointments overview card', () => {
  render(<OverviewDashboard />);
  const cardElement = screen.getByText(/Appointments Overview/i);
  expect(cardElement).toBeInTheDocument();
});

test('renders upcoming appointments card', () => {
  render(<OverviewDashboard />);
  const cardElement = screen.getByText(/Upcoming Appointments/i);
  expect(cardElement).toBeInTheDocument();
});
