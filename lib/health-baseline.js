// Age-band reference line for the overview cards.
//
// These are general adult health references, not diagnostic thresholds and not
// a personal prescription. The UI only colours a number when the value is on
// the unfavourable side of the reference (both "too high" and "too low" exist),
// and always prints a text explanation next to it. Sources are kept in `note`
// so the assumption can be audited without inflating the cards.

export function healthBaselineForProfile(profile = {}) {
  const age = Number(profile?.ageYears);
  if (!Number.isFinite(age) || age < 40 || age >= 60) return null;
  const ageSub = age < 50 ? '40–49 岁' : '50–59 岁';
  const sex = profile?.sex === 'male' || profile?.sex === 'female' ? profile.sex : null;
  const maleMin = age < 50 ? 38.5 : 35.6;
  const femaleMin = age < 50 ? 33.0 : 30.1;
  const chosenVo2 = sex === 'male' ? maleMin : sex === 'female' ? femaleMin : null;
  const heightCm = Number(profile?.heightCm) > 0 ? Number(profile.heightCm) : null;

  const vo2 = chosenVo2 !== null
    ? {
      kind: 'min', low: chosenVo2, lowAlert: true,
      reference: `≥${chosenVo2} mL/kg/min`,
      lowText: '低于参考范围，可循序渐进增加有氧运动',
      note: `${ageSub}${sex === 'male' ? '男性' : '女性'}的「一般」参考下限（Cooper Institute / ACSM 常模）`,
    }
    : {
      kind: 'note',
      reference: `男≥${maleMin} / 女≥${femaleMin} mL/kg/min`,
      note: `${ageSub}「一般」参考下限（Cooper Institute / ACSM 常模）；档案性别未知，不作红黄判断`,
    };

  return {
    ageBand: '40-59',
    ageLabel: '40–59 岁',
    title: '40–59 岁健康参考基线',
    note: '按一般成人健康建议设置的参考线，不是诊断，也不是个人处方；持续异常或有不适请咨询医生。',
    heightCm,
    metrics: {
      restingHeartRate: {
        kind: 'range', low: 60, high: 100, lowAlert: false, highAlert: true,
        reference: '60–100 次/分',
        highText: '高于参考范围，建议复测；持续偏高或不适请咨询医生',
        note: '成人静息心率常见参考范围（American Heart Association）；长期运动者可低于 60。',
      },
      sleepHours: {
        kind: 'range', low: 7, high: 9, lowAlert: true, highAlert: true,
        reference: '7–9 小时/晚',
        lowText: '低于参考范围，建议规律作息、保证睡眠',
        highText: '高于参考范围；偶尔补觉常见，长期偏长请结合情况',
        note: '成年人推荐睡眠时长（National Sleep Foundation；AASM/SRS 建议 ≥7 小时）。',
      },
      weightKg: {
        kind: 'bmi', bmiLow: 18.5, bmiHigh: 23.9, heightCm,
        reference: 'BMI 18.5–23.9',
        lowText: 'BMI 低于参考范围，建议关注营养',
        highText: 'BMI 高于参考范围，建议关注体重管理',
        note: '中国 18–64 岁成人健康体重 BMI 参考（《中国居民膳食指南（2022）》）；由体重和身高计算。',
      },
      steps: {
        kind: 'range', low: 8000, high: 10000, lowAlert: true, highAlert: false,
        reference: '8,000–10,000 步/天',
        lowText: '低于参考范围，可循序渐进增加日常步行',
        note: '60 岁以下成人观察到的步数与死亡风险平台区间（Lancet Public Health 2022 荟萃分析）；高于 10,000 不视为风险。',
      },
      activeEnergyKcal: {
        kind: 'range', low: 240, high: 360, lowAlert: true, highAlert: false,
        reference: '240–360 千卡/天',
        lowText: '低于粗略参考，可增加中等强度日常活动',
        note: '粗略参考：按成人每日总能量约 1600–2400 千卡的约 15% 估算（《中国居民膳食指南（2022）》）；个体差异大。',
      },
      vo2Max: vo2,
      exerciseMinutes: {
        kind: 'range', low: 150 / 7, high: null, lowAlert: true, highAlert: false,
        reference: '≥150 分钟/周（≈21.4 分钟/日）',
        lowText: '低于 WHO 每周 150 分钟参考',
        note: 'WHO 18–64 岁建议：每周至少 150 分钟中等强度身体活动；卡片按记录日日均对比。',
      },
      hrvMs: {
        kind: 'personal',
        reference: '个人 90 天中位数',
        lowText: '低于个人基线 20% 以上，可留意睡眠、压力与恢复',
        note: 'HRV SDNN 受设备、测量方式和时段影响，没有公认的按年龄统一切点；只作为个人趋势参考。',
        alertBelowRatio: 0.8,
      },
    },
  };
}
