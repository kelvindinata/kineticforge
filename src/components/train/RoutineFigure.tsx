// Head centre, spine and legs, highlighted arm or leg, optional motion cue.
const poses:Record<string,[number,number,string,string,string?]>={
  march:[60,20,'M60 30V68L47 110M60 36L43 50L33 40','M60 68L84 65L81 88M60 36L77 52L90 47','M94 78V58l-5 6'],
  kick:[60,20,'M60 30V68L48 110M60 36L38 55M60 36L83 55','M60 68L103 55','M99 86Q111 70 107 47l-5 7'],
  twist:[50,42,'M50 52L70 78L98 102H111M70 78L35 76L30 109H18','M50 52L48 14M50 52L38 99'],
  squat:[48,33,'M51 43L72 77L38 80L48 110H30','M51 45H13','M90 49V83l-6-7'],
  circle:[60,29,'M60 39V75M43 110L60 75L77 110','M19 42H101','M13 55A17 17 0 1 1 31 29l-7 1'],
  chest:[60,26,'M60 36V73M43 110L60 73L77 110','M19 23V49L60 42L101 49V23','M37 28H14l6-5M83 28H106l-6-5'],
  cat:[22,62,'M32 62Q58 38 84 62V105H108','M32 62V105H20','M38 71Q60 87 79 71'],
  plank:[19,53,'M29 58L73 82L111 104','M29 58V105H16','M51 36V55l-5-6'],
  jack:[60,26,'M60 36V70M27 109L60 70L93 109','M23 11L60 42L97 11'],
  heel:[49,20,'M52 30L61 67L51 109M53 40L28 59','M61 67L77 89L96 59M53 40L79 56L96 59'],
  side:[53,30,'M55 40L61 72L28 77L20 109M55 41L27 44','M61 72L103 109M55 41L87 39'],
  fold:[33,58,'M43 59L76 67L87 109H74','M76 67L35 105V95M43 59L36 96'],
  hip:[61,31,'M61 41L65 76L30 76V109H15','M65 76L92 107H111M61 41L76 10'],
  calf:[46,26,'M49 36L65 67L40 79L39 109H25M16 17V111','M49 40H17M65 67L98 109H86'],
  shoulder:[60,24,'M60 34V72M45 110L60 72L75 110','M77 43L24 41M43 48L53 58L57 33'],
  child:[39,86,'M48 81L84 70L65 101H109','M48 81L14 103H6'],
  neck:[48,24,'M55 34L60 44V76M46 110L60 76L74 110','M43 75V44H77V75','M72 13Q57 4 40 10l6 3'],
  breathe:[60,22,'M60 32V73M44 110L60 73L76 110','M60 59L37 54L48 40H72L83 54L60 59','M32 63H12l6-5M88 63H108l-6-5'],
  four:[60,20,'M60 30V66L57 109M60 40L34 67M60 40L89 64','M60 66L91 77L43 84'],
  triceps:[60,33,'M60 43V75M45 110L60 75L75 110','M47 46L40 10L58 49M73 46L74 15L40 10'],
  wrist:[77,24,'M77 34V72M62 110L77 72L92 110','M77 44H30V26M77 46L54 59L26 35'],
  bend:[42,29,'M47 39Q62 53 60 72M42 110L60 72L78 110','M57 45Q59 5 19 13M47 42L31 71'],
  butterfly:[60,38,'M60 48V88M60 88L18 83L60 106L102 83L60 88','M45 54L43 80L60 104L77 80L75 54'],
};
const groups:Record<string,string>={
  march:'wu_march_jacks cd_hiit_walk wu_hiit_bounce',kick:'wu_leg_swings',twist:'wu_worlds_greatest',
  squat:'wu_bw_squat_prep wu_fb_squat_twist',circle:'wu_arm_circles wu_hiit_arm_swing wu_fb_arm_hip',
  chest:'wu_band_pullapart cd_chest_door',cat:'wu_cat_cow',plank:'wu_scap_pushup wu_fb_inchworm',
  jack:'wu_fb_jump',heel:'wu_hiit_butt_kicks cd_quad cd_hiit_quad_hip',side:'wu_hiit_lateral',
  fold:'cd_hamstring cd_fb_hamstring cd_hiit_fold',four:'cd_figure4',calf:'cd_calf_breath cd_hiit_calf',
  shoulder:'cd_cross_shoulder',child:'cd_childs_pose cd_fb_child',neck:'cd_neck_breath',hip:'cd_fb_hip_flexor',breathe:'cd_fb_breath'
};
export function RoutineFigure({id,title}:{id:string;title:string}){
  const key=Object.keys(groups).find(k=>groups[k].split(' ').includes(id))??id;
  const [x,y,body,limbs,arrow]=poses[key]??poses.breathe;
  return <svg role="img" aria-label={title+' position'} viewBox="0 0 120 120" className="mx-auto h-32 w-full rounded-xl bg-[#090D16]" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="60" cy="111" rx="53" ry="4" fill="#18283a"/>
    <circle cx={x} cy={y} r="8" fill="#dbeafe"/>
    <path d={body} stroke="#cbd5e1" strokeWidth="6"/>
    <path d={limbs} stroke="#2dd4bf" strokeWidth="6"/>
    {arrow&&<path d={arrow} stroke="#fbbf24" strokeWidth="2.5"/>}
  </svg>
}