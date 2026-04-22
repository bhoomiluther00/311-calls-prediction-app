document.addEventListener("DOMContentLoaded", function () {
  const yearDropdown = document.getElementById("year");
  const currentYear = new Date().getFullYear();
  for (let i = 1; i <= 5; i++) {
      let option = document.createElement("option");
      option.value = currentYear + i;
      option.textContent = currentYear + i;
      yearDropdown.appendChild(option);
  }
});

document.getElementById("fetchData").addEventListener("click", async function () {
  const season = document.getElementById("season").value;
  const year = document.getElementById("year").value;
  try {
      const rawData = await fetchDataForSeason(season, 5);
      console.log(rawData)
      const predictedData = predictFutureData(rawData, year);
      renderChart(predictedData);
  } catch (error) {
      console.error("Error fetching data:", error);
  }
});

// Function to get the corresponding months for a given season
function getMonthsBySeason(season) {
  switch (season.toLowerCase()) {
      case 'spring':
          return [4, 5, 6]; // March, April, May
      case 'summer':
          return [7, 8, 9]; // June, July, August
      case 'fall':
      case 'autumn':
          return [10, 11, 12]; // September, October, November
      case 'winter':
          return [1, 2, 3]; // December, January, February
      default:
          throw new Error('Invalid season. Please enter "spring", "summer", "fall", or "winter".');
  }
}

// Function to make API requests for the specified months and years
async function fetchDataForSeason(season, years) {
  const months = getMonthsBySeason(season);
  const currentYear = new Date().getFullYear();
  const results = [];

  for (let year = 0; year < years; year++) {
      const targetYear = currentYear - year;
      for (const month of months) {
          const startDate = new Date(targetYear, month - 1, 1).toISOString().slice(0, -1);
          const endDate = new Date(targetYear, month, 0).toISOString().slice(0, -1); // Last day of the month

          // Replace with your actual API endpoint
          const apiUrl = `https://data.winnipeg.ca/resource/yg42-q284.json?$where=call_time%20%3E=%20%27${startDate}%27%20AND%20call_time%20%3C=%20%27${endDate}%27`;
          
          try {
              const response = await fetch(apiUrl);
              const data = await response.json();
              results.push(...data); // Assuming the response is an array of calls
          } catch (error) {
              console.error(`Error fetching data for ${targetYear}-${month}:`, error);
          }
      }
  }
  
  return results;
}

function processHistoricalData(data, months) {
  const monthCounts = {};

  data.forEach(entry => {
      const entryDate = new Date(entry.sr_date);
      const month = (entryDate.getMonth() + 1).toString().padStart(2, "0");

      if (months.includes(month)) {
          monthCounts[month] = (monthCounts[month] || 0) + 1;
      }
  });

  return monthCounts;
}

function predictFutureData(rawData, futureYear) {
  // First, identify all unique incident types
  const incidentTypes = new Set();
  rawData.forEach(incident => {
    if (incident.incident_type) {
      incidentTypes.add(incident.incident_type);
    } else {
      incidentTypes.add('Unknown');
    }
  });
  
  // Group incidents by year and incident type
  const yearlyCountsByType = {};
  
  rawData.forEach(incident => {
    const callDate = new Date(incident.call_time);
    const year = callDate.getFullYear();
    const incidentType = incident.incident_type || 'Unknown';
    
    // Initialize nested structure if needed
    if (!yearlyCountsByType[year]) {
      yearlyCountsByType[year] = {};
    }
    if (!yearlyCountsByType[year][incidentType]) {
      yearlyCountsByType[year][incidentType] = 0;
    }
    
    // Count incidents by year and type
    yearlyCountsByType[year][incidentType]++;
  });
  
  console.log("Yearly counts by type:", yearlyCountsByType);
  
  // Calculate growth rates by type based on historical data
  const growthRatesByType = {};
  const typeTrendData = {};
  
  // Initialize trend data structure for each type
  incidentTypes.forEach(type => {
    typeTrendData[type] = [];
  });
  
  // Sort years in ascending order
  const years = Object.keys(yearlyCountsByType).map(Number).sort((a, b) => a - b);
  
  // Collect yearly counts for trend analysis
  years.forEach(year => {
    incidentTypes.forEach(type => {
      const count = yearlyCountsByType[year][type] || 0;
      if (count > 0) {
        typeTrendData[type].push({ year, count });
      }
    });
  });
  
  // Calculate average yearly growth rate for each type
  incidentTypes.forEach(type => {
    const data = typeTrendData[type];
    
    if (data.length >= 2) {
      // Calculate year-over-year growth rates
      const yearlyGrowthRates = [];
      for (let i = 1; i < data.length; i++) {
        const currentCount = data[i].count;
        const previousCount = data[i-1].count;
        
        if (previousCount > 0) {
          const growthRate = (currentCount - previousCount) / previousCount;
          yearlyGrowthRates.push(growthRate);
        }
      }
      
      // Calculate median growth rate to avoid outliers skewing the average
      if (yearlyGrowthRates.length > 0) {
        yearlyGrowthRates.sort((a, b) => a - b);
        const mid = Math.floor(yearlyGrowthRates.length / 2);
        const medianGrowth = yearlyGrowthRates.length % 2 === 0 
          ? (yearlyGrowthRates[mid-1] + yearlyGrowthRates[mid]) / 2 
          : yearlyGrowthRates[mid];
          
        growthRatesByType[type] = medianGrowth;
      } else {
        // Default to slight growth if can't calculate
        growthRatesByType[type] = 0.02; // 2% default
      }
    } else {
      // Not enough data for trend analysis, use default
      growthRatesByType[type] = 0.02; // 2% default
    }
  });
  
  console.log("Calculated growth rates by type:", growthRatesByType);
  
  // Calculate latest average as baseline
  const baselineCounts = {};
  
  // Use the most recent 1-3 years of data for baseline
  const recentYears = years.slice(-3);
  
  incidentTypes.forEach(type => {
    let total = 0;
    let yearCount = 0;
    
    recentYears.forEach(year => {
      if (yearlyCountsByType[year] && yearlyCountsByType[year][type]) {
        total += yearlyCountsByType[year][type];
        yearCount++;
      }
    });
    
    if (yearCount > 0) {
      baselineCounts[type] = total / yearCount;
    } else {
      baselineCounts[type] = 0;
    }
  });
  
  console.log("Baseline counts by type:", baselineCounts);
  
  // Predict future data using calculated growth rates
  const predictedData = {};
  const currentYear = new Date().getFullYear();
  const yearsToPrediction = futureYear - currentYear;
  
  incidentTypes.forEach(type => {
    if (baselineCounts[type] > 0) {
      const growthRate = growthRatesByType[type];
      const predictedCount = baselineCounts[type] * Math.pow(1 + growthRate, yearsToPrediction);
      predictedData[type] = Math.round(predictedCount);
    } else {
      predictedData[type] = 0;
    }
  });
  
  return {
    seasonYear: futureYear,
    predictions: predictedData,
    growthRates: growthRatesByType
  };
}


let myChart = null;
// Function to render an improved chart
function renderChart(data) {
  const ctx = document.getElementById("chartCanvas").getContext("2d");
  
  if (myChart) myChart.destroy();
  
  const { seasonYear, predictions, growthRates } = data;
  
  // Sort incident types by number of predicted calls (descending)
  const sortedTypes = Object.keys(predictions)
    .filter(type => predictions[type] > 0) // Only show types with predictions
    .sort((a, b) => predictions[b] - predictions[a])
    .slice(0, 12); // Limit to top 12 for better visibility
  
  // Create a color palette that's visually pleasing and accessible
  const generateColorPalette = (numColors) => {
    const baseColors = [
      { r: 66, g: 133, b: 244 },   // Blue
      { r: 219, g: 68, b: 55 },    // Red
      { r: 244, g: 180, b: 0 },    // Yellow
      { r: 15, g: 157, b: 88 },    // Green
      { r: 171, g: 71, b: 188 },   // Purple
      { r: 255, g: 112, b: 67 },   // Orange
      { r: 0, g: 172, b: 193 },    // Teal
      { r: 124, g: 179, b: 66 },   // Light green
      { r: 3, g: 169, b: 244 },    // Light blue
      { r: 239, g: 83, b: 80 },    // Light red
      { r: 255, g: 167, b: 38 },   // Amber
      { r: 141, g: 110, b: 99 }    // Brown
    ];
    
    return baseColors.slice(0, numColors).map(color => ({
      backgroundColor: `rgba(${color.r}, ${color.g}, ${color.b}, 0.7)`,
      borderColor: `rgba(${color.r}, ${color.g}, ${color.b}, 1)`
    }));
  };
  
  const colorPalette = generateColorPalette(sortedTypes.length);
  
  // Format numbers for better readability
  const formatNumber = (num) => {
    return new Intl.NumberFormat().format(num);
  };
  
  // Create horizontal grouped bar chart to show both predicted values and growth rates
  myChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: sortedTypes.map(type => type.length > 20 ? type.substring(0, 20) + '...' : type),
      datasets: [
        {
          label: `Predicted Calls`,
          data: sortedTypes.map(type => predictions[type]),
          backgroundColor: sortedTypes.map((_, i) => colorPalette[i].backgroundColor),
          borderColor: sortedTypes.map((_, i) => colorPalette[i].borderColor),
          borderWidth: 1,
          borderRadius: 6,
          barPercentage: 0.9,
          categoryPercentage: 0.8
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: 'y',
      layout: {
        padding: {
          top: 20,
          right: 25,
          bottom: 20,
          left: 20
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          grid: {
            color: 'rgba(0, 0, 0, 0.05)'
          },
          ticks: {
            font: {
              size: 12
            },
            callback: function(value) {
              return formatNumber(value);
            }
          },
          title: {
            display: true,
            text: 'Predicted Number of Calls',
            font: {
              size: 14,
              weight: 'bold'
            },
            padding: {top: 10, bottom: 0}
          }
        },
        y: {
          grid: {
            display: false
          },
          ticks: {
            font: {
              size: 12
            }
          },
          title: {
            display: true,
            text: 'Incident Type',
            font: {
              size: 14,
              weight: 'bold'
            },
            padding: {top: 0, bottom: 10}
          }
        }
      },
      plugins: {
        legend: {
          position: 'top',
          labels: {
            padding: 20,
            font: {
              size: 14
            }
          }
        },
        title: {
          display: true,
          text: `Top 311 Call Types Predictions`,
          font: {
            size: 18,
            weight: 'bold'
          },
          padding: {top: 10, bottom: 30}
        },
        tooltip: {
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          titleFont: {
            size: 14,
            weight: 'bold'
          },
          bodyFont: {
            size: 13
          },
          padding: 15,
          cornerRadius: 8,
          callbacks: {
            title: function(context) {
              // Show full type name in tooltip
              const typeIndex = context[0].dataIndex;
              return sortedTypes[typeIndex];
            },
            label: function(context) {
              const type = sortedTypes[context.dataIndex];
              const growthRate = growthRates[type] || 0;
              const growthPercent = (growthRate * 100).toFixed(1);
              const growthDirection = growthRate >= 0 ? "+" : "";
              return [
                `Predicted calls: ${formatNumber(context.raw)}`,
                `Growth rate: ${growthDirection}${growthPercent}% yearly`,
                `Growth trend: ${growthRate > 0.05 ? "🔺 High" : growthRate > 0 ? "➡️ Moderate" : "🔻 Decreasing"}`
              ];
            }
          }
        },
        datalabels: {
          display: false
        }
      }
    }
  });
  
  // Add a small legend explaining the growth indicators
  const chartContainer = document.querySelector('.chart-container');
  let legendDiv = document.getElementById('growth-legend');
  
  if (!legendDiv) {
    legendDiv = document.createElement('div');
    legendDiv.id = 'growth-legend';
    legendDiv.style.marginTop = '20px';
    legendDiv.style.fontSize = '13px';
    legendDiv.style.textAlign = 'center';
    legendDiv.style.color = '#555';
    legendDiv.innerHTML = `
      <strong>Growth Indicators:</strong> 
      <span style="margin-left: 10px;">🔺 High Growth (>5%)</span> 
      <span style="margin-left: 10px;">➡️ Moderate Growth (0-5%)</span> 
      <span style="margin-left: 10px;">🔻 Decreasing (<0%)</span>
    `;
    chartContainer.appendChild(legendDiv);
  }
}

// Update the chart container styling to make it larger
document.addEventListener("DOMContentLoaded", function() {
  // Set up year dropdown and other initialization
  const yearDropdown = document.getElementById("year");
  const currentYear = new Date().getFullYear();
  for (let i = 1; i <= 5; i++) {
      let option = document.createElement("option");
      option.value = currentYear + i;
      option.textContent = currentYear + i;
      yearDropdown.appendChild(option);
  }
  
  // Enhance chart container styling
  const chartContainer = document.querySelector('.chart-container');
  if (chartContainer) {
    chartContainer.style.height = '500px';
    chartContainer.style.maxWidth = '100%';
    chartContainer.style.padding = '25px';
    chartContainer.style.borderRadius = '15px';
    chartContainer.style.boxShadow = '0 4px 20px rgba(0, 0, 0, 0.08)';
    chartContainer.style.backgroundColor = 'white';
  }
});