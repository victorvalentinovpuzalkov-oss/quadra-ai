"use client";

import { useEffect, useState } from "react";
import ModelCard from "./ModelCard";


type Model = {
  name: string;
  model: string;
  ram: number;
  disk: number;
  type: string;
  tier: string;
};


export default function ModelList() {


  const [models, setModels] = useState<Model[]>([]);

  const [installed, setInstalled] = useState<string[]>([]);



  async function refreshInstalled() {

    const res = await fetch("/api/ollama");

    const data = await res.json();


    setInstalled(
      data.models?.map((m:any)=>
        m.model
      ) || []
    );

  }




  useEffect(() => {


    async function loadModels() {

      try {


        const res = await fetch("/models.json");

        const data = await res.json();


        setModels(data);


        refreshInstalled();



      } catch(err) {

        console.error(err);

      }

    }


    loadModels();


    const interval = setInterval(() => {

      refreshInstalled();

    },3000);


    return () => clearInterval(interval);


  }, []);







  return (

    <div className="models-grid">


      {
        models.map((model)=>(


          <ModelCard

            key={model.model}

            model={model}

            installed={
              installed.some(
                installedModel =>
                  installedModel === model.model ||
                  installedModel.startsWith(model.model)
              )
            }

          />


        ))
      }


    </div>

  );

}