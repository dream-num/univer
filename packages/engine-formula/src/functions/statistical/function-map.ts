/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type { FunctionDefinition } from '../base-function';
import { ExcelAvedev } from './avedev';
import { ExcelAverage } from './average';
import { AverageWeighted } from './average-weighted';
import { ExcelAveragea } from './averagea';
import { ExcelAverageif } from './averageif';
import { Averageifs } from './averageifs';
import { BetaDist } from './beta-dist';
import { BetaInv } from './beta-inv';
import { ExcelBinomDist } from './binom-dist';
import { ExcelBinomDistRange } from './binom-dist-range';
import { ExcelBinomInv } from './binom-inv';
import { ExcelChisqDist } from './chisq-dist';
import { ExcelChiSquareRightTail } from './chisq-dist-rt';
import { ExcelChisqInv } from './chisq-inv';
import { ExcelChiSquareInverseRightTail } from './chisq-inv-rt';
import { ExcelChisquareTest } from './chisq-test';
import { ConfidenceNorm } from './confidence-norm';
import { ExcelConfidenceT } from './confidence-t';
import { Correl } from './correl';
import { Count } from './count';
import { Counta } from './counta';
import { ExcelCountblank } from './countblank';
import { ExcelCountif } from './countif';
import { Countifs } from './countifs';
import { CovarianceP } from './covariance-p';
import { CovarianceS } from './covariance-s';
import { ExcelDevsq } from './devsq';
import { ExcelExponDist } from './expon-dist';
import { ExcelFDist } from './f-dist';
import { ExcelFDistRt } from './f-dist-rt';
import { ExcelFInv } from './f-inv';
import { ExcelFInvRt } from './f-inv-rt';
import { ExcelFTest } from './f-test';
import { Fisher } from './fisher';
import { Fisherinv } from './fisherinv';
import { Forecast } from './forecast';
import { ForecastEts } from './forecast-ets';
import { ForecastEtsConfint } from './forecast-ets-confint';
import { ForecastEtsSeasonality } from './forecast-ets-seasonality';
import { ForecastEtsStat } from './forecast-ets-stat';
import { ForecastLinear } from './forecast-linear';
import { Frequency } from './frequency';
import { FUNCTION_NAMES_STATISTICAL } from './function-names';
import { ExcelGamma } from './gamma';
import { ExcelGammaDist } from './gamma-dist';
import { ExcelGammaInv } from './gamma-inv';
import { ExcelLogGamma } from './gammaln';
import { GammalnPrecise } from './gammaln-precise';
import { Gauss } from './gauss';
import { ExcelGeomean } from './geomean';
import { Growth } from './growth';
import { ExcelHarmean } from './harmean';
import { ExcelHypgeomDist } from './hypgeom-dist';
import { Intercept } from './intercept';
import { ExcelKurt } from './kurt';
import { Large } from './large';
import { Linest } from './linest';
import { Logest } from './logest';
import { ExcelLognormDist } from './lognorm-dist';
import { ExcelLogNormInv } from './lognorm-inv';
import { Marginoferror } from './marginoferror';
import { ExcelMax } from './max';
import { ExcelMaxa } from './maxa';
import { ExcelMaxifs } from './maxifs';
import { ExcelMedian } from './median';
import { ExcelMin } from './min';
import { ExcelMina } from './mina';
import { ExcelMinifs } from './minifs';
import { ExcelModeMult } from './mode-mult';
import { ExcelModeSngl } from './mode-sngl';
import { ExcelNegbinomDist } from './negbinom-dist';
import { ExcelNormDist } from './norm-dist';
import { ExcelNormInv } from './norm-inv';
import { ExcelNormSDist } from './norm-s-dist';
import { ExcelNormSInv } from './norm-s-inv';
import { Pearson } from './pearson';
import { PercentileExc } from './percentile-exc';
import { PercentileInc } from './percentile-inc';
import { ExcelPercentrankExc } from './percentrank-exc';
import { ExcelPercentrank } from './percentrank-inc';
import { Permut } from './permut';
import { Permutationa } from './permutationa';
import { Phi } from './phi';
import { ExcelPoisson } from './poisson-dist';
import { Prob } from './prob';
import { QuartileExc } from './quartile-exc';
import { QuartileInc } from './quartile-inc';
import { RankAvg } from './rank-avg';
import { RankEq } from './rank-eq';
import { Rsq } from './rsq';
import { ExcelSkew } from './skew';
import { ExcelSkewP } from './skew-p';
import { Slope } from './slope';
import { Small } from './small';
import { Standardize } from './standardize';
import { ExcelPopulationDeviation } from './stdev-p';
import { ExcelSampleDeviation } from './stdev-s';
import { ExcelStdeva } from './stdeva';
import { ExcelStdevpa } from './stdevpa';
import { Steyx } from './steyx';
import { ExcelTDist } from './t-dist';
import { ExcelTDist2T } from './t-dist-2t';
import { ExcelTDistRt } from './t-dist-rt';
import { ExcelTInv } from './t-inv';
import { ExcelTInv2t } from './t-inv-2t';
import { ExcelTTest } from './t-test';
import { Trend } from './trend';
import { ExcelTrimmean } from './trimmean';
import { ExcelPopulationVariance } from './var-p';
import { ExcelSampleVariance } from './var-s';
import { ExcelVara } from './vara';
import { ExcelVarpa } from './varpa';
import { ExcelWeibullDist } from './weibull-dist';
import { ExcelZTest } from './z-test';

export const functionStatistical: FunctionDefinition[] = [
    [ExcelAvedev, FUNCTION_NAMES_STATISTICAL.AVEDEV],
    [ExcelAverage, FUNCTION_NAMES_STATISTICAL.AVERAGE],
    [AverageWeighted, FUNCTION_NAMES_STATISTICAL.AVERAGE_WEIGHTED],
    [ExcelAveragea, FUNCTION_NAMES_STATISTICAL.AVERAGEA],
    [ExcelAverageif, FUNCTION_NAMES_STATISTICAL.AVERAGEIF],
    [Averageifs, FUNCTION_NAMES_STATISTICAL.AVERAGEIFS],
    [BetaDist, FUNCTION_NAMES_STATISTICAL.BETA_DIST],
    [BetaInv, FUNCTION_NAMES_STATISTICAL.BETA_INV],
    [ExcelBinomDist, FUNCTION_NAMES_STATISTICAL.BINOM_DIST],
    [ExcelBinomDistRange, FUNCTION_NAMES_STATISTICAL.BINOM_DIST_RANGE],
    [ExcelBinomInv, FUNCTION_NAMES_STATISTICAL.BINOM_INV],
    [ExcelChisqDist, FUNCTION_NAMES_STATISTICAL.CHISQ_DIST],
    [ExcelChiSquareRightTail, FUNCTION_NAMES_STATISTICAL.CHISQ_DIST_RT],
    [ExcelChisqInv, FUNCTION_NAMES_STATISTICAL.CHISQ_INV],
    [ExcelChiSquareInverseRightTail, FUNCTION_NAMES_STATISTICAL.CHISQ_INV_RT],
    [ExcelChisquareTest, FUNCTION_NAMES_STATISTICAL.CHISQ_TEST],
    [ConfidenceNorm, FUNCTION_NAMES_STATISTICAL.CONFIDENCE_NORM],
    [ExcelConfidenceT, FUNCTION_NAMES_STATISTICAL.CONFIDENCE_T],
    [Correl, FUNCTION_NAMES_STATISTICAL.CORREL],
    [Count, FUNCTION_NAMES_STATISTICAL.COUNT],
    [Counta, FUNCTION_NAMES_STATISTICAL.COUNTA],
    [ExcelCountblank, FUNCTION_NAMES_STATISTICAL.COUNTBLANK],
    [ExcelCountif, FUNCTION_NAMES_STATISTICAL.COUNTIF],
    [Countifs, FUNCTION_NAMES_STATISTICAL.COUNTIFS],
    [CovarianceP, FUNCTION_NAMES_STATISTICAL.COVARIANCE_P],
    [CovarianceS, FUNCTION_NAMES_STATISTICAL.COVARIANCE_S],
    [ExcelDevsq, FUNCTION_NAMES_STATISTICAL.DEVSQ],
    [ExcelExponDist, FUNCTION_NAMES_STATISTICAL.EXPON_DIST],
    [ExcelFDist, FUNCTION_NAMES_STATISTICAL.F_DIST],
    [ExcelFDistRt, FUNCTION_NAMES_STATISTICAL.F_DIST_RT],
    [ExcelFInv, FUNCTION_NAMES_STATISTICAL.F_INV],
    [ExcelFInvRt, FUNCTION_NAMES_STATISTICAL.F_INV_RT],
    [ExcelFTest, FUNCTION_NAMES_STATISTICAL.F_TEST],
    [Fisher, FUNCTION_NAMES_STATISTICAL.FISHER],
    [Fisherinv, FUNCTION_NAMES_STATISTICAL.FISHERINV],
    [Forecast, FUNCTION_NAMES_STATISTICAL.FORECAST],
    [ForecastEts, FUNCTION_NAMES_STATISTICAL.FORECAST_ETS],
    [ForecastEtsConfint, FUNCTION_NAMES_STATISTICAL.FORECAST_ETS_CONFINT],
    [ForecastEtsSeasonality, FUNCTION_NAMES_STATISTICAL.FORECAST_ETS_SEASONALITY],
    [ForecastEtsStat, FUNCTION_NAMES_STATISTICAL.FORECAST_ETS_STAT],
    [ForecastLinear, FUNCTION_NAMES_STATISTICAL.FORECAST_LINEAR],
    [Frequency, FUNCTION_NAMES_STATISTICAL.FREQUENCY],
    [ExcelGamma, FUNCTION_NAMES_STATISTICAL.GAMMA],
    [ExcelGammaDist, FUNCTION_NAMES_STATISTICAL.GAMMA_DIST],
    [ExcelGammaInv, FUNCTION_NAMES_STATISTICAL.GAMMA_INV],
    [ExcelLogGamma, FUNCTION_NAMES_STATISTICAL.GAMMALN],
    [GammalnPrecise, FUNCTION_NAMES_STATISTICAL.GAMMALN_PRECISE],
    [Gauss, FUNCTION_NAMES_STATISTICAL.GAUSS],
    [ExcelGeomean, FUNCTION_NAMES_STATISTICAL.GEOMEAN],
    [Growth, FUNCTION_NAMES_STATISTICAL.GROWTH],
    [ExcelHarmean, FUNCTION_NAMES_STATISTICAL.HARMEAN],
    [ExcelHypgeomDist, FUNCTION_NAMES_STATISTICAL.HYPGEOM_DIST],
    [Intercept, FUNCTION_NAMES_STATISTICAL.INTERCEPT],
    [ExcelKurt, FUNCTION_NAMES_STATISTICAL.KURT],
    [Large, FUNCTION_NAMES_STATISTICAL.LARGE],
    [Linest, FUNCTION_NAMES_STATISTICAL.LINEST],
    [Logest, FUNCTION_NAMES_STATISTICAL.LOGEST],
    [ExcelLognormDist, FUNCTION_NAMES_STATISTICAL.LOGNORM_DIST],
    [ExcelLogNormInv, FUNCTION_NAMES_STATISTICAL.LOGNORM_INV],
    [Marginoferror, FUNCTION_NAMES_STATISTICAL.MARGINOFERROR],
    [ExcelMax, FUNCTION_NAMES_STATISTICAL.MAX],
    [ExcelMaxa, FUNCTION_NAMES_STATISTICAL.MAXA],
    [ExcelMaxifs, FUNCTION_NAMES_STATISTICAL.MAXIFS],
    [ExcelMedian, FUNCTION_NAMES_STATISTICAL.MEDIAN],
    [ExcelMin, FUNCTION_NAMES_STATISTICAL.MIN],
    [ExcelMina, FUNCTION_NAMES_STATISTICAL.MINA],
    [ExcelMinifs, FUNCTION_NAMES_STATISTICAL.MINIFS],
    [ExcelModeMult, FUNCTION_NAMES_STATISTICAL.MODE_MULT],
    [ExcelModeSngl, FUNCTION_NAMES_STATISTICAL.MODE_SNGL],
    [ExcelNegbinomDist, FUNCTION_NAMES_STATISTICAL.NEGBINOM_DIST],
    [ExcelNormDist, FUNCTION_NAMES_STATISTICAL.NORM_DIST],
    [ExcelNormInv, FUNCTION_NAMES_STATISTICAL.NORM_INV],
    [ExcelNormSDist, FUNCTION_NAMES_STATISTICAL.NORM_S_DIST],
    [ExcelNormSInv, FUNCTION_NAMES_STATISTICAL.NORM_S_INV],
    [Pearson, FUNCTION_NAMES_STATISTICAL.PEARSON],
    [PercentileExc, FUNCTION_NAMES_STATISTICAL.PERCENTILE_EXC],
    [PercentileInc, FUNCTION_NAMES_STATISTICAL.PERCENTILE_INC],
    [ExcelPercentrankExc, FUNCTION_NAMES_STATISTICAL.PERCENTRANK_EXC],
    [ExcelPercentrank, FUNCTION_NAMES_STATISTICAL.PERCENTRANK_INC],
    [Permut, FUNCTION_NAMES_STATISTICAL.PERMUT],
    [Permutationa, FUNCTION_NAMES_STATISTICAL.PERMUTATIONA],
    [Phi, FUNCTION_NAMES_STATISTICAL.PHI],
    [ExcelPoisson, FUNCTION_NAMES_STATISTICAL.POISSON_DIST],
    [Prob, FUNCTION_NAMES_STATISTICAL.PROB],
    [QuartileExc, FUNCTION_NAMES_STATISTICAL.QUARTILE_EXC],
    [QuartileInc, FUNCTION_NAMES_STATISTICAL.QUARTILE_INC],
    [RankAvg, FUNCTION_NAMES_STATISTICAL.RANK_AVG],
    [RankEq, FUNCTION_NAMES_STATISTICAL.RANK_EQ],
    [Rsq, FUNCTION_NAMES_STATISTICAL.RSQ],
    [ExcelSkew, FUNCTION_NAMES_STATISTICAL.SKEW],
    [ExcelSkewP, FUNCTION_NAMES_STATISTICAL.SKEW_P],
    [Slope, FUNCTION_NAMES_STATISTICAL.SLOPE],
    [Small, FUNCTION_NAMES_STATISTICAL.SMALL],
    [Standardize, FUNCTION_NAMES_STATISTICAL.STANDARDIZE],
    [ExcelPopulationDeviation, FUNCTION_NAMES_STATISTICAL.STDEV_P],
    [ExcelSampleDeviation, FUNCTION_NAMES_STATISTICAL.STDEV_S],
    [ExcelStdeva, FUNCTION_NAMES_STATISTICAL.STDEVA],
    [ExcelStdevpa, FUNCTION_NAMES_STATISTICAL.STDEVPA],
    [Steyx, FUNCTION_NAMES_STATISTICAL.STEYX],
    [ExcelTDist, FUNCTION_NAMES_STATISTICAL.T_DIST],
    [ExcelTDist2T, FUNCTION_NAMES_STATISTICAL.T_DIST_2T],
    [ExcelTDistRt, FUNCTION_NAMES_STATISTICAL.T_DIST_RT],
    [ExcelTInv, FUNCTION_NAMES_STATISTICAL.T_INV],
    [ExcelTInv2t, FUNCTION_NAMES_STATISTICAL.T_INV_2T],
    [ExcelTTest, FUNCTION_NAMES_STATISTICAL.T_TEST],
    [Trend, FUNCTION_NAMES_STATISTICAL.TREND],
    [ExcelTrimmean, FUNCTION_NAMES_STATISTICAL.TRIMMEAN],
    [ExcelPopulationVariance, FUNCTION_NAMES_STATISTICAL.VAR_P],
    [ExcelSampleVariance, FUNCTION_NAMES_STATISTICAL.VAR_S],
    [ExcelVara, FUNCTION_NAMES_STATISTICAL.VARA],
    [ExcelVarpa, FUNCTION_NAMES_STATISTICAL.VARPA],
    [ExcelWeibullDist, FUNCTION_NAMES_STATISTICAL.WEIBULL_DIST],
    [ExcelZTest, FUNCTION_NAMES_STATISTICAL.Z_TEST],
];
