import ModelList from "../components/ModelList";

export default function Home(){


return (

<main>


<section className="hero">

  <div className="badge">
    LOCAL AI PLATFORM
  </div>

  <h1>
    Quadra AI
  </h1>

  <p>
    Tutti i modelli AI locali.
    <br />
    Illimitati. Privati. Senza API.
  </p>


  <div className="buttons">

    <button className="primary">
      Inizia
    </button>

    <button className="secondary">
      Esplora modelli
    </button>

  </div>

</section>



<h2 className="section-title">
  Modelli AI disponibili
</h2>

<ModelList />







</main>

)

}