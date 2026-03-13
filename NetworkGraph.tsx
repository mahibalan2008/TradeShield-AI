import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { NetworkData, NetworkNode, NetworkLink } from '../types';

interface Props {
  data: NetworkData;
}

const NetworkGraph: React.FC<Props> = ({ data }) => {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current || !data.nodes.length) return;

    const width = 800;
    const height = 600;

    // Clear previous content
    d3.select(svgRef.current).selectAll("*").remove();

    const svg = d3.select(svgRef.current)
      .attr("viewBox", [0, 0, width, height])
      .attr("style", "max-width: 100%; height: auto;");

    const simulation = d3.forceSimulation<NetworkNode>(data.nodes as any)
      .force("link", d3.forceLink<NetworkNode, NetworkLink>(data.links as any).id((d: any) => d.id).distance(150))
      .force("charge", d3.forceManyBody().strength(-300))
      .force("center", d3.forceCenter(width / 2, height / 2));

    const link = svg.append("g")
      .attr("stroke", "#999")
      .attr("stroke-opacity", 0.6)
      .selectAll("line")
      .data(data.links)
      .join("line")
      .attr("stroke-width", (d: any) => Math.sqrt(d.value) / 1000)
      .attr("stroke", (d: any) => d.isSuspicious ? "#ef4444" : "#999");

    const node = svg.append("g")
      .attr("stroke", "#fff")
      .attr("stroke-width", 1.5)
      .selectAll("circle")
      .data(data.nodes)
      .join("circle")
      .attr("r", (d: any) => Math.sqrt(d.totalVolume) / 500 + 5)
      .attr("fill", (d: any) => d.isSuspicious ? "#ef4444" : "#10b981")
      .call(drag(simulation) as any);

    node.append("title")
      .text((d: any) => `${d.name}\nVolume: $${d.totalVolume.toLocaleString()}\nTransactions: ${d.transactionCount}`);

    const label = svg.append("g")
      .selectAll("text")
      .data(data.nodes)
      .join("text")
      .attr("dy", -10)
      .attr("text-anchor", "middle")
      .attr("font-size", "10px")
      .attr("font-family", "sans-serif")
      .attr("fill", "#374151")
      .text((d: any) => d.name);

    simulation.on("tick", () => {
      link
        .attr("x1", (d: any) => d.source.x)
        .attr("y1", (d: any) => d.source.y)
        .attr("x2", (d: any) => d.target.x)
        .attr("y2", (d: any) => d.target.y);

      node
        .attr("cx", (d: any) => d.x)
        .attr("cy", (d: any) => d.y);

      label
        .attr("x", (d: any) => d.x)
        .attr("y", (d: any) => d.y);
    });

    function drag(simulation: d3.Simulation<any, undefined>) {
      function dragstarted(event: any) {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        event.subject.fx = event.subject.x;
        event.subject.fy = event.subject.y;
      }

      function dragged(event: any) {
        event.subject.fx = event.x;
        event.subject.fy = event.y;
      }

      function dragended(event: any) {
        if (!event.active) simulation.alphaTarget(0);
        event.subject.fx = null;
        event.subject.fy = null;
      }

      return d3.drag()
        .on("start", dragstarted)
        .on("drag", dragged)
        .on("end", dragended);
    }

  }, [data]);

  return (
    <div className="bg-white rounded-2xl p-6 border border-[#E5E7EB] shadow-sm overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-lg font-bold text-[#111827]">Fraud Network Graph</h3>
          <p className="text-sm text-[#6B7280]">Visualizing relationships between companies and suspicious trade clusters.</p>
        </div>
        <div className="flex items-center gap-4 text-xs font-semibold">
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-[#10b981]" />
            <span>Normal</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-[#ef4444]" />
            <span>Suspicious</span>
          </div>
        </div>
      </div>
      <div className="relative aspect-video w-full bg-[#F9FAFB] rounded-xl border border-dashed border-[#E5E7EB] flex items-center justify-center">
        <svg ref={svgRef} className="w-full h-full" />
      </div>
    </div>
  );
};

export default NetworkGraph;
