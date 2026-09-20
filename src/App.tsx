import './App.css'
import Calendar from './Calendar'

function App() {
  return (
    <>
      <header className="app-header">
        <h1>My Calendar</h1>
      </header>

      <Calendar />

      <div className="ticks"></div>
      <section id="spacer"></section>
    </>
  )
}

export default App