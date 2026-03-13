export interface TradeTransaction {
  id: string;
  date: string;
  customer: string;
  product: string;
  amount: number;
  unitPrice: number;
  marketPrice: number;
  quantity: number;
  origin: string;
  destination: string;
  route: string;
  routeStops: string[];
  counterparty: string;
  shippingDocId: string;
  invoiceId: string;
  riskScore: number;
  anomalyTags: string[];
  explanations: string[];
  fraudType: 'Normal' | 'Over-Invoicing' | 'Under-Invoicing' | 'TBML' | 'Duplicate';
  status: 'Flagged' | 'Safe' | 'Pending' | 'Approved' | 'Rejected';
}

export interface RiskMetric {
  name: string;
  value: number;
}

import * as d3 from 'd3';

export interface NetworkNode extends d3.SimulationNodeDatum {
  id: string;
  name: string;
  type: 'company';
  isSuspicious: boolean;
  transactionCount: number;
  totalVolume: number;
}

export interface NetworkLink extends d3.SimulationLinkDatum<NetworkNode> {
  source: string | NetworkNode;
  target: string | NetworkNode;
  value: number;
  isSuspicious: boolean;
  product: string;
}

export interface NetworkData {
  nodes: NetworkNode[];
  links: NetworkLink[];
}
