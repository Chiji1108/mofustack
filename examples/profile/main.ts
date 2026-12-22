import { Profile } from './mofu.schema.ts'

const profile: Profile = Profile.create({ name: 'Mofu 🐾', bio: null })
console.log(JSON.stringify(profile))

const result = Profile.safeParse({ name: '', age: 151 })
if (!result.success) {
  for (const issue of result.error.issues) {
    console.log(issue.path.join('.'), issue.code, issue.message)
  }
}
