export function profileFormDataToInput(data: FormData) {
  const age = data.get("age");

  return {
    city: data.get("city"),
    age: typeof age === "string" ? Number(age) : age,
    gender: data.get("gender"),
    bio: data.get("bio"),
    availability: data.get("availability"),
  };
}
