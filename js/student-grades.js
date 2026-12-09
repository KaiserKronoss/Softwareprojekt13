export const STUDENT_GRADES = ["--", "-", "0", "+", "++"];
export const STUDENT_GRADE_FIELDS = { qualityGrade: "Qualität", quantityGrade: "Quantität" };

export function getStudentStrength({ qualityGrade, quantityGrade }) {
  const neutral = STUDENT_GRADES.indexOf("0");
  const points = [qualityGrade, quantityGrade].reduce((total, grade) => {
    const index = STUDENT_GRADES.indexOf(grade);
    return index === -1 ? total : total + index - neutral;
  }, 0);
  return Math.sign(points);
}

export function formatStudentGrades({ qualityGrade, quantityGrade }) {
  if (qualityGrade === undefined && quantityGrade === undefined) return "";
  return `${qualityGrade ?? "·"}/${quantityGrade ?? "·"}`;
}
