import { useMemo } from 'react';
import { EChartPanel, type EChartsOption } from '../analytics/EChartPanel';
import { escapeHtml } from '../../utils/formatters';

export interface GdpChartPoint {
  label: string;
  dateLabel: string;
  weightKg: number;
  dailyGainGrams: number | null;
  dailyGainKg: number | null;
  gainKg: number | null;
  daysSincePrevious: number | null;
}

interface GdpWeightsChartProps {
  points: GdpChartPoint[];
  accentColor: string;
}

export function GdpWeightsChart({ points, accentColor }: GdpWeightsChartProps) {
  const option = useMemo<EChartsOption>(() => {
    const xLabels = points.map((p) => `${p.label}\n${p.dateLabel}`);
    const weightSeriesData = points.map((p) => Number(p.weightKg.toFixed(2)));
    const gdpSeriesData = points.map((p) =>
      p.dailyGainGrams !== null ? p.dailyGainGrams : null
    );
    const hasGdpPoints = gdpSeriesData.some((v) => v !== null);

    const lineStyle = { color: accentColor, width: 2.5 };
    const lineItemStyle = {
      color: accentColor,
      borderColor: '#FFFFFF',
      borderWidth: 2,
    };

    return {
      animation: false,
      textStyle: {
        fontFamily: 'Inter, Roboto, system-ui, sans-serif',
        color: '#334155',
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#FFFFFF',
        borderColor: '#CBD5E1',
        borderWidth: 1,
        textStyle: {
          color: '#0F172A',
          fontSize: 12,
        },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [params];
          const first = list[0] as { dataIndex?: number } | undefined;
          const idx = typeof first?.dataIndex === 'number' ? first.dataIndex : -1;
          const pt = points[idx];
          if (!pt) return '';

          const lines = [
            `<strong>${escapeHtml(pt.label)}</strong> · ${escapeHtml(pt.dateLabel)}`,
            `Peso: <b>${pt.weightKg.toFixed(2)} kg</b>`,
          ];
          if (pt.dailyGainGrams !== null && pt.dailyGainKg !== null) {
            lines.push(
              `GDP: <b>${pt.dailyGainGrams} g/día</b> (${pt.dailyGainKg.toFixed(3)} kg/día)`
            );
          }
          if (pt.gainKg !== null && pt.daysSincePrevious !== null) {
            const sign = pt.gainKg >= 0 ? '+' : '';
            const daysUnit = pt.daysSincePrevious === 1 ? 'día' : 'días';
            lines.push(
              `Ganancia: <b>${sign}${pt.gainKg.toFixed(2)} kg</b> en ${pt.daysSincePrevious} ${daysUnit}`
            );
          }
          return lines.join('<br/>');
        },
      },
      legend: {
        top: 0,
        left: 0,
        itemWidth: 14,
        itemHeight: 10,
        textStyle: {
          color: '#334155',
          fontSize: 12,
          fontWeight: 600,
        },
        data: hasGdpPoints ? ['Peso (kg)', 'GDP (g/día)'] : ['Peso (kg)'],
      },
      grid: {
        top: 40,
        left: 52,
        right: hasGdpPoints ? 60 : 24,
        bottom: 48,
      },
      xAxis: {
        type: 'category',
        data: xLabels,
        axisLine: { lineStyle: { color: '#CBD5E1' } },
        axisTick: { alignWithLabel: true, lineStyle: { color: '#CBD5E1' } },
        axisLabel: {
          color: '#334155',
          fontSize: 11,
          lineHeight: 15,
        },
      },
      yAxis: hasGdpPoints
        ? [
            {
              type: 'value',
              name: 'kg',
              nameTextStyle: { color: '#334155', fontSize: 11, fontWeight: 600 },
              axisLine: { show: true, lineStyle: { color: '#CBD5E1' } },
              axisLabel: { color: '#334155', fontSize: 11 },
              splitLine: { lineStyle: { color: '#E2E8F0', type: 'dashed' } },
            },
            {
              type: 'value',
              name: 'g/día',
              nameTextStyle: { color: '#1B4332', fontSize: 11, fontWeight: 600 },
              axisLine: { show: true, lineStyle: { color: '#CBD5E1' } },
              axisLabel: { color: '#1B4332', fontSize: 11 },
              splitLine: { show: false },
            },
          ]
        : [
            {
              type: 'value',
              name: 'kg',
              nameTextStyle: { color: '#334155', fontSize: 11, fontWeight: 600 },
              axisLine: { show: true, lineStyle: { color: '#CBD5E1' } },
              axisLabel: { color: '#334155', fontSize: 11 },
              splitLine: { lineStyle: { color: '#E2E8F0', type: 'dashed' } },
            },
          ],
      series: hasGdpPoints
        ? [
            {
              name: 'GDP (g/día)',
              type: 'bar',
              yAxisIndex: 1,
              barMaxWidth: 32,
              itemStyle: {
                color: '#1B4332',
                borderRadius: [4, 4, 0, 0],
              },
              data: gdpSeriesData,
            },
            {
              name: 'Peso (kg)',
              type: 'line',
              yAxisIndex: 0,
              smooth: false,
              symbol: 'circle',
              symbolSize: 8,
              lineStyle,
              itemStyle: lineItemStyle,
              data: weightSeriesData,
            },
          ]
        : [
            {
              name: 'Peso (kg)',
              type: 'line',
              smooth: false,
              symbol: 'circle',
              symbolSize: 8,
              lineStyle,
              itemStyle: lineItemStyle,
              data: weightSeriesData,
            },
          ],
    };
  }, [points, accentColor]);

  return (
    <div className="gdp-chart-wrap">
      <EChartPanel
        option={option}
        height={null}
        className="gdp-chart-canvas"
        ariaLabel="Gráfica de evolución de peso en kilogramos y ganancia diaria de peso en gramos por día"
      />
    </div>
  );
}
