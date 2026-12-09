// Each entry is a separate measurement bench. The line depicts a reported
// distance in metric space and does not supply surface geometry or joint centers.
export const measurements = {
  femur:{label:'Right femur length',specimen:'BYUVP 7510-18078',metres:.5308,dimension:'Published femur length',
    source:'Pintore et al. 2024 · table 1',url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC7616063/#T1',
    note:'This measurement sets the scale of the comparative hip experiment. The individual and the pelvic midline remain unresolved.'},
  leftFemur:{label:'Left femur length · BYUVP 2586',specimen:'BYUVP 2586',metres:.4813,dimension:'Published femur length',
    source:'Pintore et al. 2024 · table 1',url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC7616063/#T1',
    note:'This left femur belongs to a separate specimen record. No contralateral pairing is established.'},
  longFemur:{label:'Right femur length · BYUVP 1833',specimen:'BYUVP 1833',metres:.5735,dimension:'Published femur length',
    source:'Pintore et al. 2024 · table 1',url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC7616063/#T1',
    note:'Recorded as a separate femur. Whole-animal length and mass remain open.'},
  tibia:{label:'Tibia length',specimen:'CEU 184v.260',metres:.505,dimension:'Published total tibial length',
    source:'Malafaia et al. · table 2',url:'https://doi.org/10.3390/d15020141',
    note:'This tibia is a separate record from the 530.8 mm femur. The longitudinal endpoints do not establish a knee-to-ankle pivot distance.'},
  width:{label:'Distal tibia width',specimen:'CEU 184v.260',metres:.145,dimension:'Distal mediolateral width',
    source:'Malafaia et al. · table 2',url:'https://doi.org/10.3390/d15020141',
    note:'The span depicts a transverse measurement of the distal tibia. A complete cross-sectional contour remains unknown.'}
};
