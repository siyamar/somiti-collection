import * as dashboardService from '../services/dashboardService.js';

export async function getDashboard(req, res, next) {
  try {
    const { date } = req.query;
    const data = await dashboardService.getDashboardData(date);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function getFunds(req, res, next) {
  try {
    const { from, to } = req.query;
    res.json(await dashboardService.getFundSummary(from, to));
  } catch (err) {
    next(err);
  }
}
