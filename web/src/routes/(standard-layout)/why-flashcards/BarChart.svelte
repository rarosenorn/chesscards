<script>
	import { Chart, BarController, BarElement, 
		CategoryScale, LinearScale } from "chart.js"
	import ChartDataLabels from "chartjs-plugin-datalabels"
	import { onMount } from "svelte"

	let { id, data, labels, colors,  title, subtitle, note, source } = $props();

	onMount(() => {
		Chart.register(BarController, BarElement, CategoryScale, 
			LinearScale, ChartDataLabels);

		// the app's own lettering, in the greys of its text
		const font = { family: getComputedStyle(document.body).fontFamily, size: 13 };
		new Chart(document.getElementById(id), {
			type: "bar",
			data: {
				labels: labels,
				datasets: [{
					data: data,
					backgroundColor: colors,
					hoverBackgroundColor: colors,
					// outlined in black, as the paper's bars are
					borderColor: "black",
					borderWidth: 1,
					// slim bars with air between them, however few there are
					barPercentage: 0.55,
					maxBarThickness: 56
				}]
			},
			options: {
				aspectRatio: 1.7,
				scales: {
					x: {
						grid: { display: false },
						border: { color: "#999" },
						ticks: { color: "#444", font }
					},
					y: {
						beginAtZero: true,
						max: 1,
						grid: { color: "#ececec" },
						border: { display: false },
						ticks: { color: "#888", stepSize: 0.2, font }
					}
				},
				plugins: {
					datalabels: {
						color: "#222",
						align: "end",
						anchor: "end",
						offset: 2,
						font: { ...font, weight: 600 },
						formatter: value => value.toFixed(2)
					}
				}
			}
		});
	})
</script>

<div class="chart">
	<p class="title">{title}</p>
	{#if subtitle}
		<p class="subtitle">{subtitle}</p>
	{/if}
	<div class="plot">
		<canvas id={id}></canvas>
	</div>
	{#if note}
		<p class="note">Note: {note}</p>
	{/if}
	<p class="source">Source: {source}</p>
</div>

<style>
	.title {
		font-weight: 500;
		font-size: 1.1rem;
		margin-bottom: 5px;
	}
	/* room after a chart's source before what follows */
	.chart {
		margin-bottom: 28px;
	}
	/* narrower than the page's measure, so the bars stand apart */
	.plot {
		max-width: 620px;
		margin: 8px 0;
	}
	.subtitle {
		color: dimgrey;
	}
	.note {
		font-size: 0.9rem;
		color: dimgrey;
	}
	.source {
		font-size: 0.9rem;
		color: dimgrey;
	}
</style>

