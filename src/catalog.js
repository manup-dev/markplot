// Every chart form the language draws, with the shortest source that makes it.
// One list feeds the gallery, the tests and (later) the text a model reads to learn the language.
const SALES = `data sales
  month, region, revenue, cost
  2026-01, North, 120, 80
  2026-01, South, 90, 70
  2026-02, North, 135, 85
  2026-02, South, 98, 72
  2026-03, North, 150, 95
  2026-03, South, 91, 75
  2026-04, North, 171, 99
  2026-04, South, 110, 78
  2026-05, North, 164, 104
  2026-05, South, 126, 80
  2026-06, North, 190, 110
  2026-06, South, 140, 86
`;

const one = (title, flags, data, marks) => `chart "${title}"${flags ? ` ${flags}` : ''}\n  data\n${data.trim().split('\n').map((l) => `    ${l.trim()}`).join('\n')}\n${marks.map((m) => `  ${m}`).join('\n')}\n`;
const shared = (title, flags, marks) => `${SALES}chart "${title}"${flags ? ` ${flags}` : ''}\n${marks.map((m) => `  ${m}`).join('\n')}\n`;

const LANGS = `
language, users
Python, 51
JavaScript, 62
Go, 14
Rust, 13
Kotlin, 9`;

const SCORES = `
team, score
Core, 62
Core, 71
Core, 68
Core, 75
Core, 80
Core, 66
Core, 97
Growth, 55
Growth, 59
Growth, 61
Growth, 72
Growth, 64
Growth, 58
Growth, 30
Infra, 78
Infra, 82
Infra, 85
Infra, 74
Infra, 88
Infra, 91
Infra, 79`;

const COUNTRIES = `
country, income, life, population
Norway, 82, 83.2, 5.5
Japan, 42, 84.8, 125
Brazil, 15, 75.9, 214
India, 7, 70.2, 1408
Nigeria, 5, 53.6, 213
Germany, 58, 80.9, 83
Mexico, 20, 70.2, 127`;

const WEEKS = `
week, signups
2026-01-05, 310
2026-01-12, 335
2026-01-19, 322
2026-01-26, 368
2026-02-02, 291
2026-02-09, 340
2026-02-16, 385
2026-02-23, 472`;

export const CHART_TYPES = [
  { name: 'bar', title: 'Bar', note: 'One bar per category. Add sort=-y to rank.', source: one('Users by language', '', LANGS, ['bar x=language y=users sort=-y']) },
  { name: 'bar-flip', title: 'Horizontal bar', note: 'flip turns any chart on its side; nothing else changes.', source: one('Users by language', 'flip', LANGS, ['bar x=language y=users sort=-y']) },
  { name: 'bar-dodge', title: 'Grouped bar', note: 'dodge puts the series side by side.', source: shared('Revenue by month and region', '', ['bar x=month y=revenue color=region dodge']) },
  { name: 'bar-stack', title: 'Stacked bar', note: 'stack adds the series up.', source: shared('Revenue by month', '', ['bar x=month y=revenue color=region stack']) },
  { name: 'bar-percent', title: '100% stacked bar', note: 'stack=percent shows each series as a share.', source: shared('Share of revenue', 'flip', ['bar x=month y=revenue color=region stack=percent']) },
  { name: 'bar-range', title: 'Range bar', note: 'y and y2 give a bar that floats between two values.', source: one('Daily temperature range (°C)', '', `
day, low, high
Mon, 4, 11
Tue, 6, 14
Wed, 3, 9
Thu, 7, 16
Fri, 9, 18`, ['bar x=day y=low y2=high']) },
  { name: 'line', title: 'Line', note: 'Dates on x make a time axis.', source: shared('Revenue over time', '', ['line x=month y=revenue color=region']) },
  { name: 'line-smooth', title: 'Smooth and step lines', note: 'curve=smooth never overshoots the data; curve=step holds a value until it changes.', source: shared('Cost over time', '', ['line x=month y=cost color=region curve=smooth']) },
  { name: 'area', title: 'Area', note: 'A line with its weight filled in.', source: shared('Total revenue', '', ['area x=month y=sum(revenue)']) },
  { name: 'area-stack', title: 'Stacked area', note: 'stack shows parts of a changing whole.', source: shared('Revenue by region', '', ['area x=month y=revenue color=region stack']) },
  { name: 'area-band', title: 'Band with a line', note: 'area with y and y2 draws a range; a line sits on top.', source: one('Forecast with range', '', `
week, low, mid, high
2026-01-05, 40, 44, 48
2026-01-12, 41, 47, 53
2026-01-19, 43, 51, 60
2026-01-26, 44, 56, 68
2026-02-02, 46, 60, 77`, ['area x=week y=low y2=high', 'line x=week y=mid']) },
  { name: 'scatter', title: 'Scatter', note: 'One point per row.', source: one('Income and life expectancy', '', COUNTRIES, ['point x=income y=life', 'scale y zero=false']) },
  { name: 'bubble', title: 'Bubble', note: 'size= scales the area of each point; text adds names.', source: one('Income, life expectancy and population', '', COUNTRIES, ['point x=income y=life size=population', 'text x=income y=life label=country', 'scale y domain=40..90']) },
  { name: 'histogram', title: 'Histogram', note: 'Short for bar x=bin(score) y=count().', source: one('Spread of scores', '', SCORES, ['histogram x=score bins=8']) },
  { name: 'boxplot', title: 'Box plot', note: 'Median, quartiles, whiskers and outliers, worked out from the rows.', source: one('Scores by team', '', SCORES, ['boxplot x=team y=score']) },
  { name: 'heatmap', title: 'Heatmap', note: 'Two categories and a number shown as depth of one colour.', source: one('Sign-ups by day and hour', '', `
day, hour, signups
Mon, 09:00, 12
Mon, 12:00, 30
Mon, 15:00, 22
Mon, 18:00, 9
Tue, 09:00, 15
Tue, 12:00, 34
Tue, 15:00, 28
Tue, 18:00, 11
Wed, 09:00, 18
Wed, 12:00, 41
Wed, 15:00, 25
Wed, 18:00, 14
Thu, 09:00, 10
Thu, 12:00, 29
Thu, 15:00, 31
Thu, 18:00, 8
Fri, 09:00, 7
Fri, 12:00, 21
Fri, 15:00, 16
Fri, 18:00, 4`, ['heatmap x=hour y=day color=signups']) },
  { name: 'pie', title: 'Pie', note: 'Short for bar y=users color=language stack on a polar chart.', source: one('Users by language', '', LANGS, ['pie x=language y=users']) },
  { name: 'donut', title: 'Donut', note: 'A pie with the total in the middle.', source: one('Users by language', '', LANGS, ['donut x=language y=users']) },
  { name: 'radar', title: 'Radar', note: 'Short for line on a polar chart. Needs three or more categories.', source: one('Skill profile', '', `
skill, who, level
Design, Ana, 8
Code, Ana, 6
Writing, Ana, 9
Data, Ana, 5
Speaking, Ana, 7
Design, Ben, 4
Code, Ben, 9
Writing, Ben, 6
Data, Ben, 8
Speaking, Ben, 5`, ['radar x=skill y=level color=who']) },
  { name: 'waterfall', title: 'Waterfall', note: 'Each bar starts where the last one ended; total adds the closing bar.', source: one('From revenue to profit', '', `
step, amount
Revenue, 420
Cost of goods, -180
Salaries, -110
Marketing, -45
Interest, 12`, ['waterfall x=step y=amount total']) },
  { name: 'lollipop', title: 'Lollipop', note: 'Short for rule plus point: a lighter bar chart.', source: one('Users by language', 'flip', LANGS, ['lollipop x=language y=users']) },
  { name: 'dumbbell', title: 'Dumbbell', note: 'rule joins two values; two point marks cap it.', source: one('Pay before and after', 'flip', `
role, before, after
Engineer, 82, 96
Designer, 70, 81
Support, 48, 60
Sales, 64, 69`, ['rule x=role y=before y2=after', 'point x=role y=before', 'point x=role y=after']) },
  { name: 'bullet', title: 'Bar with a target', note: 'rule y=number draws a reference line with a name.', source: shared('Revenue against target', '', ['bar x=month y=sum(revenue)', 'rule y=280 "Target"']) },
  { name: 'combo', title: 'Bars with a line', note: 'Marks layer in the order written and share both axes.', source: shared('Revenue and cost', '', ['bar x=month y=sum(revenue)', 'line x=month y=sum(cost)']) },
  { name: 'log', title: 'Log scale', note: 'scale y log for values that span several powers of ten.', source: one('Storage cost per GB', '', `
year, dollars
1990, 9000
1995, 1100
2000, 11
2005, 1.2
2010, 0.09
2015, 0.03
2020, 0.02`, ['line x=year y=dollars', 'scale y log']) },
  { name: 'facet', title: 'Small multiples', note: 'facet= draws one panel per value, on shared axes.', source: shared('Revenue and cost by region', 'facet=region', ['area x=month y=revenue', 'line x=month y=cost']) },
  { name: 'change', title: 'Week over week', note: 'growth(column) is each value against the one before it, in percent; change(column) is the plain difference. A second number looks further back: growth(signups, 4).', source: one('Sign-ups, week over week', '', WEEKS, ['bar x=week y=growth(signups)']) },
  { name: 'trend', title: 'Trend line', note: 'trend fits a straight line through a mark. It has an address like a reference line.', source: one('Weekly sign-ups', '', WEEKS, ['line x=week y=signups', 'trend']) },
  { name: 'callout', title: 'Callout', note: 'callout x=value "Text" rings the mark at that x and names it. Add y= to place it yourself.', source: one('Weekly sign-ups', '', WEEKS, ['line x=week y=signups', 'callout x=2026-02-02 "Pricing change"', 'callout x=2026-02-23 "Launch"']) },
  { name: 'running', title: 'Running total', note: 'running(column) adds up as it goes along x. With a rule it shows when a target is reached.', source: one('Sign-ups so far', '', WEEKS, ['area x=week y=running(signups)', 'rule y=1500 "Quarter goal"']) },
  { name: 'rolling', title: 'Moving average', note: 'rolling(column, 3) is the mean of the last three values: the noise goes, the direction stays.', source: one('Weekly sign-ups, smoothed', '', WEEKS, ['bar x=week y=signups', 'line x=week y=rolling(signups, 3) "3-week average"']) },
  { name: 'index', title: 'Indexed to 100', note: 'index(column) sets each series to 100 at its first value, so series of different sizes can be compared by growth.', source: shared('Revenue since January, indexed', '', ['line x=month y=index(revenue) color=region', 'rule y=100']) },
  { name: 'share', title: 'Share of total', note: 'share(column) is each value as a percentage of its series total.', source: one('Where users come from', 'flip', LANGS, ['bar x=language y=share(users) sort=-y']) },
  { name: 'band', title: 'Marker and shaded range', note: 'rule x=value "Text" marks a place on x; band x=from..to "Text" shades a stretch of it; band y=low..high shades a range of values.', source: one('Weekly sign-ups', '', WEEKS, ['line x=week y=signups', 'band x=2026-02-02..2026-02-16 "Campaign"', 'rule x=2026-02-23 "Launch"']) },
  { name: 'heatmap-diverging', title: 'Heatmap around zero', note: 'When values fall on both sides of zero, a heatmap uses two colours that meet at zero: a correlation matrix, or change against a baseline.', source: one('How the measures move together', '', `
a, b, r
Price, Price, 1
Price, Demand, -0.72
Price, Returns, 0.18
Demand, Price, -0.72
Demand, Demand, 1
Demand, Returns, -0.31
Returns, Price, 0.18
Returns, Demand, -0.31
Returns, Returns, 1`, ['heatmap x=a y=b color=r']) },
  { name: 'stat', title: 'Stat tiles', note: 'One number per tile. y2 is an earlier value: the tile says how far the number moved from it. Each cell keeps its own unit.', source: one('This quarter', '', `
metric, value, previous
Revenue, $48200, $41000
New customers, 312, 340
Churn, 2.1%, 2.4%
Average deal, $1540, $1540`, ['stat x=metric y=value y2=previous']) },
  { name: 'funnel', title: 'Funnel', note: 'One bar per stage, in the order written, with the share that made it from the stage before.', source: one('From visit to purchase', '', `
stage, people
Visited, 12400
Signed up, 4960
Activated, 3100
Subscribed, 870`, ['funnel x=stage y=people']) },
  { name: 'gauge', title: 'Gauge', note: 'One value against a range. scale y domain= sets the range; rule y= marks a target.', source: one('Uptime this quarter (%)', '', `
service, uptime
API, 99.2
Web, 97.4
Jobs, 91`, ['gauge x=service y=uptime', 'scale y domain=80..100', 'rule y=99 "Target"']) },
  { name: 'treemap', title: 'Treemap', note: 'Tiles sized by value. color= keeps a group together and gives it a colour.', source: one('Cloud spend by service', '', `
team, service, spend
Platform, Compute, 420
Platform, Storage, 180
Platform, Network, 95
Data, Warehouse, 310
Data, Pipelines, 140
Product, Hosting, 160
Product, Email, 45
Product, Search, 70`, ['treemap x=service y=spend color=team']) },
  { name: 'sankey', title: 'Sankey', note: 'from= and to= name the two ends of each flow. A name on both sides joins the steps up.', source: one('Where sign-ups come from and go', '', `
source, target, people
Search, Signed up, 520
Ads, Signed up, 310
Referral, Signed up, 170
Signed up, Free plan, 640
Signed up, Paid plan, 240
Signed up, Left, 120
Free plan, Paid plan, 90`, ['sankey from=source to=target y=people']) },
  { name: 'sparkline', title: 'Sparkline', note: 'A bare line: no axes, no title, for use beside a number.', source: shared('Revenue trend', '', ['sparkline x=month y=sum(revenue)']) },
];
